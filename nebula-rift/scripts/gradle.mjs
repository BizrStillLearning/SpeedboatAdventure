// Menjalankan Gradle dengan JDK 21+ dan Android SDK yang ditemukan di mesin ini, tanpa mengubah variabel sistem.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const win = process.platform === 'win32', home = homedir(), java = dir => join(dir, 'bin', win ? 'java.exe' : 'java');
const inside = root => existsSync(root) ? readdirSync(root).map(name => join(root, name)) : [];
const jdks = [process.env.JAVA_HOME, ...inside('C:/Program Files/Android').map(d => join(d, 'jbr')), ...inside('C:/Program Files/Eclipse Adoptium'),
  '/Applications/Android Studio.app/Contents/jbr/Contents/Home', '/opt/android-studio/jbr', ...inside('/usr/lib/jvm')].filter(Boolean);
const major = dir => { const r = spawnSync(java(dir), ['-version'], { encoding: 'utf8' }); return r.status === 0 ? Number(/version "(\d+)/.exec(r.stderr)?.[1] ?? 0) : 0; };
const jdk = jdks.find(dir => existsSync(java(dir)) && major(dir) >= 21);
const sdk = [process.env.ANDROID_HOME, join(home, 'AppData/Local/Android/Sdk'), join(home, 'Library/Android/sdk'), join(home, 'Android/Sdk')].find(d => d && existsSync(d));
if (!jdk || !sdk) { console.error(`Tidak ditemukan: ${[!jdk && 'JDK 21 atau lebih baru', !sdk && 'Android SDK'].filter(Boolean).join(' dan ')}. Pasang Android Studio, atau isi JAVA_HOME dan ANDROID_HOME.`); process.exit(1); }
console.log(`JDK: ${jdk}\nSDK: ${sdk}`);
const run = spawnSync(win ? '.\\gradlew.bat' : './gradlew', process.argv.slice(2), { cwd: 'android', stdio: 'inherit', shell: win, env: { ...process.env, JAVA_HOME: jdk, ANDROID_HOME: sdk } });
process.exit(run.status ?? 1);
