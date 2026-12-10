// ============================================================
//  firebase-config.js —— 观众手机互动的连接信息
//  主屏（index.html）和手机页（audience.html）共用这个文件。
//  两项都留空时，观众互动自动关闭，主屏游戏照常运行。
// ============================================================

// 【第 1 处】Realtime Database 的网址。
// 在 Firebase 控制台的 Realtime Database 页面顶部复制，长得像下面其中一种：
//   "https://你的项目-default-rtdb.firebaseio.com"
//   "https://你的项目-default-rtdb.asia-southeast1.firebasedatabase.app"
// 这个网址不是密码，公开没关系；谁能写什么由 database.rules.json 里的规则限制。
const FIREBASE_DATABASE_URL = "";

// 【第 2 处】部署后的网站地址，二维码会指向它下面的 audience.html。例如：
//   "https://你的用户名.github.io/cullinan/"
// 主屏直接用部署后的网址打开时可以留空；
// 主屏用 localhost 打开时必须填，因为手机访问不到你电脑的 localhost。
const AUDIENCE_SITE_URL = "https://cjameeely.github.io/cullinan/";

// 【备用通道】第 1 处留空时，改用免费的公共消息中转 ntfy.sh，不用注册就能扫码互动。
// 下面这个名字相当于"房间号"，主屏和手机靠它对上。名字是随机的，但不是密码：
// 知道它的人都能看到、也能发消息，所以别在弹幕里发私人信息。屏幕上乱发时按 M 暂停。
// 限制：同一个网络（比如教室 Wi-Fi）下所有手机合计大约每 5 秒 1 条，开头可以连发几十条；
// 人多又都连同一个 Wi-Fi 时，让大家用流量，或者换成 Firebase。
// 填了 Firebase 就不走这里。不想要备用通道就改成 ""。
const RELAY_TOPIC = "cullinan-4xhwe396nebd";
