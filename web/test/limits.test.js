import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as web from '../src/lib/limits.js';
import * as server from '../../server/items.js';

test('the Edit dialog’s limits are the server’s', () => {
  assert.equal(web.MAX_NOTE, server.MAX_NOTE);
  assert.equal(web.MAX_PREMISE, server.MAX_PREMISE);
});
