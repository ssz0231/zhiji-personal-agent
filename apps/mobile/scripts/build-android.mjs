import { spawn, spawnSync } from 'node:child_process';
import { copyFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') throw new Error('此脚本用于当前 Windows 独立 SDK 构建环境。');
const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(mobile, '../..');
const sdk = resolve(root, '.android-sdk');
await stat(resolve(sdk, 'platforms/android-37.0/android.jar'));
await stat(resolve(sdk, 'ndk/27.1.12297006'));
await stat(resolve(root, '.build-tools/ninja/ninja.exe'));
const debugKey = resolve(mobile, 'android/app/debug.keystore');
if (!existsSync(debugKey)) {
  const keytool = process.env.JAVA_HOME ? resolve(process.env.JAVA_HOME, 'bin/keytool.exe') : 'keytool';
  const signing = spawnSync(keytool, ['-genkeypair', '-keystore', debugKey, '-storepass', 'android', '-alias', 'androiddebugkey', '-keypass', 'android', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Android Debug,O=Android,C=US'], { stdio: 'inherit' });
  if (signing.error || signing.status !== 0) throw new Error('无法创建本机内测签名，请检查 JDK keytool；不要上传签名文件。');
}
const env = { ...process.env, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk, ANDROID_USER_HOME: resolve(sdk, 'user'), GRADLE_USER_HOME: resolve(root, '.gradle-home'), EXPO_NO_TELEMETRY: '1' };
const command = 'gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon --no-parallel --max-workers=1 --console=plain';
const child = spawn('cmd.exe', ['/d', '/s', '/c', command], { cwd: resolve(mobile, 'android'), env, stdio: 'inherit', windowsVerbatimArguments: true });
const code = await new Promise((done, reject) => { child.on('error', reject); child.on('exit', done); });
if (code !== 0) process.exit(code ?? 1);
const { version } = JSON.parse(await readFile(resolve(mobile, 'package.json'), 'utf8'));
const output = resolve(root, `releases/zhiji-android-preview-v${version}-arm64.apk`);
await copyFile(resolve(mobile, 'android/app/build/outputs/apk/release/app-release.apk'), output);
console.log(`内测 APK：${output}（arm64，调试签名，不可作为商店正式签名包）`);
