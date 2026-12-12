import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(mobile, '../..');
const adb = process.env.ADB_PATH || resolve(root, '.android-sdk/platform-tools/adb.exe');
function run(args) {
  const result = spawnSync(adb, args, { encoding: 'utf8' });
  if (result.error || result.status !== 0) throw new Error('ADB 执行失败，请检查 SDK 与 USB 设备授权。');
  return result.stdout;
}
const devices = run(['devices']).split(/\r?\n/).slice(1).map(line => line.trim().split(/\s+/)).filter(line => line.length >= 2);
const allowed = devices.filter(line => line[1] === 'device');
if (allowed.length !== 1) throw new Error(allowed.length > 1 ? '连接了多台设备，请只保留本次调试手机。' : devices.some(line => line[1] === 'unauthorized') ? '请在手机上确认允许这台电脑进行 USB 调试。' : '未发现已授权手机，请连接 USB 并打开 USB 调试。');
const serial = allowed[0][0];
const port = process.env.API_PORT || '8765';
if (!/^\d{4,5}$/.test(port) || Number(port) > 65535) throw new Error('API_PORT 不正确。');
run(['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`]);
if (process.argv.includes('--install')) {
  const { version } = JSON.parse(readFileSync(resolve(mobile, 'package.json'), 'utf8'));
  run(['-s', serial, 'install', '-r', resolve(root, `releases/zhiji-android-preview-v${version}-arm64.apk`)]);
  const result = run(['-s', serial, 'shell', 'am', 'start', '-n', 'com.personalagent.zhiji.preview/.MainActivity']);
  if (result.includes('Error')) throw new Error('App 未能启动，请检查安装结果。');
}
console.log(`USB 后端转发已完成。手机使用 http://localhost:${port}，访问令牌由你在本机 .env 查看。此步骤不代表真实 AI 或全部功能已验证。`);
