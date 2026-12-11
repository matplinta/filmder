// Builds the archive and installs it on the server in one go:
//
//   npm run deploy -- root@192.168.1.50      (root at your container's address)
//
// Extra ssh/scp options (for example the key file) come from DEPLOY_SSH_OPTS, split on spaces:
//
//   DEPLOY_SSH_OPTS="-i ~/.ssh/id_ed25519_filmder" npm run deploy -- root@192.168.1.50
//
// Steps: npm run package, scp the archive to a temporary directory on the target, unpack it there,
// run deploy/install.sh as the target user (must be root), remove the temporary files, print the
// service status. Only the archive is copied; .env never leaves this machine. If ssh itself fails
// after the copy (for example it cannot connect), one more ssh tries to remove the archive.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const ARCHIVE = `filmder-${version}.tgz`;

const target = process.argv[2];
if (!target || target.startsWith('-')) {
  console.error('Usage: npm run deploy -- <ssh-target>      for example: npm run deploy -- root@192.168.1.50');
  console.error('Extra ssh/scp options go in DEPLOY_SSH_OPTS, for example DEPLOY_SSH_OPTS="-i ~/.ssh/id_ed25519_filmder"');
  process.exit(2);
}
const sshOpts = (process.env.DEPLOY_SSH_OPTS ?? '').split(/\s+/).filter(Boolean);

/** Runs cmd; on failure prints why, calls onFailure(status) if given, and exits. */
function run(cmd, args, what, onFailure) {
  console.log(`\n== ${what}`);
  // cwd = repository root and a relative archive path: scp would read "C:\..." as a host name.
  const result = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) {
    console.error(`deploy: could not run ${cmd}: ${result.error.message}`);
    onFailure?.(null);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`deploy: ${what} failed (exit status ${result.status}).`);
    onFailure?.(result.status);
    process.exit(result.status ?? 1);
  }
}

run(process.execPath, ['scripts/package.mjs'], `Packaging ${ARCHIVE}`);

const remoteTgz = `/tmp/${ARCHIVE}`;
// No -q: scp's own messages are the only clue when the copy fails (key, host, port).
const sshHint = () => console.error(
  `deploy: to see why, run: ssh ${[...sshOpts, target].join(' ')} true`,
);
run('scp', [...sshOpts, ARCHIVE, `${target}:${remoteTgz}`], `Copying ${ARCHIVE} to ${target}`, sshHint);

// Exit status 255 is ssh's own failure (could not connect, connection lost): the remote shell
// below, whose trap removes the archive, may never have run. Try once to remove it; this
// attempt may well fail the same way.
function removeRemoteArchive(status) {
  if (status !== 255) return;
  console.error(`deploy: the archive may still be in ${remoteTgz} on ${target}; trying to remove it.`);
  const result = spawnSync('ssh', [...sshOpts, target, `rm -f ${remoteTgz}`], { cwd: ROOT, stdio: 'inherit' });
  if (result.status === 0) console.error(`deploy: removed ${remoteTgz} from ${target}.`);
  else console.error(`deploy: could not remove it; delete ${remoteTgz} on ${target} by hand.`);
}

// One remote shell: unpack into a fresh temporary directory, install, always clean up.
const remote = [
  'set -e',
  'dir=$(mktemp -d /tmp/filmder-deploy.XXXXXX)',
  `trap 'rm -rf "$dir" ${remoteTgz}' EXIT`,
  `tar -xzf ${remoteTgz} -C "$dir"`,
  'sh "$dir/filmder/deploy/install.sh"',
  'echo',
  'rc-service filmder status',
].join('; ');
run('ssh', [...sshOpts, target, remote], `Installing on ${target}`, removeRemoteArchive);

console.log(`\nDeployed Filmder ${version} to ${target}.`);
