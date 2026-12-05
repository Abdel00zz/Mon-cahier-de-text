import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../..', import.meta.url));

/** Java (requis par les émulateurs Firebase) : JAVA_HOME, sinon celui du PATH. */
export function javaEnvironment(env = process.env) {
  const bin = process.platform === 'win32' ? 'java.exe' : 'java';
  const home = env.JAVA_HOME && fs.existsSync(path.join(env.JAVA_HOME, 'bin', bin)) ? env.JAVA_HOME : null;
  return home ? { ...env, JAVA_HOME: home, PATH: `${path.join(home, 'bin')}${path.delimiter}${env.PATH ?? ''}` } : { ...env };
}
