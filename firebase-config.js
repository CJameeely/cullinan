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
const AUDIENCE_SITE_URL = "";
