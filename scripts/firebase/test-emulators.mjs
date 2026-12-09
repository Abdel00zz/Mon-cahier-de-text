import { spawn } from 'node:child_process';
import path from 'node:path';
import { javaEnvironment, root } from './java.mjs';

const cli = path.join(root, 'node_modules/firebase-tools/lib/bin/firebase.js');
const child = spawn(process.execPath, [cli, 'emulators:exec', '--project', 'demo-cahier-text', '--only', 'firestore,auth',
  'node --import tsx --test tests/cloud/firebase-emulator.integration.ts'], {
  cwd: root, stdio: 'inherit', windowsHide: true,
  env: { ...javaEnvironment(),
    CLOUD_PROVIDER: 'firestore', FCM_PROJECT_ID: 'demo-cahier-text', FIREBASE_WEB_API_KEY: 'emulator-key' },
});
child.on('exit', code => { process.exitCode = code ?? 1; });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
