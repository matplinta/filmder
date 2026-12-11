#!/bin/sh
# Installs or updates Filmder on Alpine Linux. Run as root from the unpacked archive:
#
#   tar -xzf filmder-<version>.tgz && sh filmder/deploy/install.sh
#
# Safe to run again for every update. It replaces /opt/filmder, but never touches the
# database in /var/lib/filmder and never overwrites an existing /etc/filmder.env.
#
# Updates roll back: the previous version is kept in /opt/filmder.old until the new one has
# restarted and answered the health check. If it does not, the previous version is put back
# and started again, and the script exits non-zero. If a run is interrupted half way, the
# next run first restores the previous version from /opt/filmder.old.
set -eu

APP_DIR=/opt/filmder
NEW_DIR=$APP_DIR.new      # the version being installed, before it is moved into place
OLD_DIR=$APP_DIR.old      # the previous version; exists only while an update is unconfirmed
TRASH_DIR=$APP_DIR.trash  # a version being deleted (renamed first, so deleting is never half-done)
DATA_DIR=/var/lib/filmder
ENV_FILE=/etc/filmder.env
LOG_FILE=/var/log/filmder.log
NODE_MAJOR_MIN=24

say() { printf '%s\n' "==> $*"; }
die() { printf '%s\n' "install.sh: $*" >&2; exit 1; }

# The unpacked filmder/ directory, wherever the script is run from.
SRC=$(cd "$(dirname "$0")/.." && pwd)

[ "$(id -u)" = 0 ] || die "run this as root."
command -v apk >/dev/null 2>&1 && command -v rc-service >/dev/null 2>&1 \
	|| die "this script is for Alpine Linux with OpenRC."
[ -f "$SRC/server/index.js" ] && [ -d "$SRC/node_modules" ] && [ -d "$SRC/web/dist" ] \
	|| die "$SRC does not look like an unpacked Filmder archive."
case $SRC in
	"$APP_DIR" | "$APP_DIR".*) die "run the script from the unpacked archive, not from $SRC." ;;
esac

# Installs the service files that belong to the app version in directory $1. Written as one
# && chain so that a failure is returned even where set -e does not apply (after ||).
install_service_files() {
	install -m 755 "$1/deploy/filmder.initd" /etc/init.d/filmder \
		&& install -m 644 "$1/deploy/filmder.logrotate" /etc/logrotate.d/filmder
}

# --- Leftovers of an interrupted run -----------------------------------------
# $OLD_DIR only exists between moving the previous version aside and the new version passing
# the health check. Finding it means the last run was interrupted in that window (with
# $APP_DIR missing, or holding a new version that was never confirmed): go back to the
# previous version, exactly as a failed update would, before doing anything else.
rm -rf "$NEW_DIR" "$TRASH_DIR"
if [ -d "$OLD_DIR" ]; then
	say "An earlier update was interrupted; restoring the version from before it"
	if [ -d "$APP_DIR" ]; then mv "$APP_DIR" "$TRASH_DIR"; fi
	mv "$OLD_DIR" "$APP_DIR"
	rm -rf "$TRASH_DIR"
	install_service_files "$APP_DIR"
fi

# --- Packages -------------------------------------------------------------
for pkg in nodejs logrotate; do
	if ! apk info -e "$pkg" >/dev/null 2>&1; then
		say "Installing $pkg"
		apk add --no-cache "$pkg"
	fi
done

NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null) \
	|| die "node does not run. Check the nodejs package: apk add nodejs"
[ "$NODE_MAJOR" -ge "$NODE_MAJOR_MIN" ] \
	|| die "Node.js $NODE_MAJOR_MIN or newer is needed, this is $(node --version). Use a newer Alpine release."
node -e "require('node:sqlite')" 2>/dev/null \
	|| die "this Node.js ($(node --version)) has no node:sqlite module, which Filmder needs."
say "Node.js $(node --version) with node:sqlite: OK"

# --- User -----------------------------------------------------------------
if ! grep -q '^filmder:' /etc/group; then
	say "Creating group filmder"
	addgroup -S filmder
fi
if ! id -u filmder >/dev/null 2>&1; then
	say "Creating user filmder"
	adduser -S -D -H -h "$DATA_DIR" -s /sbin/nologin -G filmder -g Filmder filmder
fi

# --- Data, settings, log --------------------------------------------------
# Only the directory itself; the database inside is left alone.
mkdir -p "$DATA_DIR"
chown filmder:filmder "$DATA_DIR"
chmod 750 "$DATA_DIR"

if [ -e "$ENV_FILE" ]; then
	say "Keeping the existing $ENV_FILE"
else
	say "Creating $ENV_FILE from the example"
	(umask 077 && cp "$SRC/deploy/filmder.env.example" "$ENV_FILE")
	chown root:root "$ENV_FILE"
	chmod 600 "$ENV_FILE"
fi

touch "$LOG_FILE"
chown filmder:filmder "$LOG_FILE"
chmod 640 "$LOG_FILE"

# The port the app will listen on, read the way the server reads it: anything that is not a
# whole number from 1 to 65535 means 8080 (the server logs a warning about it).
PORT=$(sed -n 's/^[[:space:]]*PORT[[:space:]]*=[[:space:]]*["'\'']\{0,1\}\([^"'\''[:space:]#]*\).*/\1/p' "$ENV_FILE" | tail -n 1)
PORT=$(printf '%s' "$PORT" | sed 's/^0*//')   # "080" is port 80, as for the server
case $PORT in
	'' | *[!0-9]* | ??????*) PORT=8080 ;;
	*) [ "$PORT" -le 65535 ] || PORT=8080 ;;
esac

# logrotate runs from crond's daily job. Not fatal: without it the log is just not rotated.
if ! rc-update show default | grep -q '^ *crond '; then
	say "Enabling crond (runs the daily log rotation)"
	rc-update add crond default || say "Could not enable crond; the log will not be rotated until it is (rc-update add crond default)"
fi
rc-service crond status >/dev/null 2>&1 || rc-service crond start \
	|| say "Could not start crond; the log will not be rotated until it runs (rc-service crond start)"

# --- Service helpers -------------------------------------------------------
# True once the app answers on $PORT, waiting up to about 15 seconds (2 seconds per attempt at most).
healthy() {
	tries=0
	while [ "$tries" -lt 15 ]; do
		if wget -q -T 2 -O /dev/null "http://127.0.0.1:$PORT/api/config" 2>/dev/null; then return 0; fi
		tries=$((tries + 1))
		sleep 1
	done
	return 1
}

# After repeated crashes supervise-daemon gives up and the service shows "crashed"; if a plain
# restart then fails, reset the service state and start it.
restart_service() {
	rc-service filmder restart && return 0
	rc-service filmder zap >/dev/null 2>&1 || true
	rc-service filmder start
}

# Called when the new version failed to restart or to answer. Puts the previous version and its
# service files back, starts it and exits non-zero. Every step is checked by hand: this must
# not stop half way because of set -e.
rollback() {
	if [ ! -d "$OLD_DIR" ]; then
		die "the service failed to start or to answer on port $PORT (first install, no previous version to go back to). See $LOG_FILE and: rc-service filmder status"
	fi
	echo
	say "The new version failed to start or to answer; putting the previous version back"
	rm -rf "$TRASH_DIR" || true
	if ! { mv "$APP_DIR" "$TRASH_DIR" && mv "$OLD_DIR" "$APP_DIR"; }; then
		die "could not move the previous version back. It is in $OLD_DIR (or $APP_DIR); see $LOG_FILE."
	fi
	rm -rf "$TRASH_DIR" || true
	install_service_files "$APP_DIR" || say "Could not reinstall the previous service files; continuing"
	say "Restarting the filmder service on the previous version"
	if restart_service && healthy; then
		die "the update was rolled back: the new version failed to start or to answer on port $PORT within 15 seconds, so the previous version was restored and is running again. See $LOG_FILE for why the new version failed."
	fi
	die "the update was rolled back to the previous version, but it does not answer on port $PORT either. See $LOG_FILE and: rc-service filmder status"
}

# --- App files and restart --------------------------------------------------
# Copy next to the old version first, so a failed copy leaves the old one in place. Then swap,
# keeping the old version in $OLD_DIR until the new one has passed the health check.
say "Installing the app into $APP_DIR"
cp -R "$SRC" "$NEW_DIR"
chown -R root:root "$NEW_DIR"
chmod -R u=rwX,go=rX "$NEW_DIR"
if [ -d "$APP_DIR" ]; then mv "$APP_DIR" "$OLD_DIR"; fi
mv "$NEW_DIR" "$APP_DIR"

# From here until the health check passes, a failure rolls back (and an interruption is
# repaired by the next run, see the start of the script).
install_service_files "$APP_DIR" || rollback
if ! rc-update show default | grep -q '^ *filmder '; then
	rc-update add filmder default || rollback
fi
say "Restarting the filmder service"
restart_service || rollback

say "Waiting for the app to answer on port $PORT"
healthy || rollback

# Confirmed: the previous version is no longer needed.
if [ -d "$OLD_DIR" ]; then
	mv "$OLD_DIR" "$TRASH_DIR"
	rm -rf "$TRASH_DIR"
fi

ADDR=$(ip -4 -o addr show scope global 2>/dev/null | awk '{ split($4, a, "/"); print a[1]; exit }')
[ "$PORT" = 80 ] && SUFFIX= || SUFFIX=":$PORT"
echo
say "Filmder is running. Open http://${ADDR:-$(hostname)}$SUFFIX/"
if ! grep -q '^[[:space:]]*TMDB_API_KEY[[:space:]]*=[[:space:]]*["'\'']\{0,1\}[^"'\''[:space:]]' "$ENV_FILE"; then
	echo
	say "Reminder: put your TMDB API key in $ENV_FILE (TMDB_API_KEY=...),"
	say "then run: rc-service filmder restart"
fi
