// ============================================================
//  realtime.js —— 和 Firebase Realtime Database 通信，主屏和手机页共用
//  数据只有一种：events 下面一条条的弹幕 / 礼物
//    弹幕 { type: "danmu", name: 网名, text: 内容,   at: 服务器时间 }
//    礼物 { type: "gift",  name: 网名, gift: 礼物id, at: 服务器时间 }
// ============================================================

const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/13.4.0/";
const STALE_MS = 15000;         // 断线重连后，超过这么久的旧消息不再播放

function realtimeConfigured() {
  return FIREBASE_DATABASE_URL.trim() !== "";
}

// 连接数据库。onStatus(true/false) 会在连上、断开时被调用（断线后会自动重连）。
// SDK 在这里才下载，所以就算 Firebase 完全打不开，也不会拖住页面其他部分。
async function connectRealtime(onStatus) {
  const { initializeApp } = await import(FIREBASE_SDK + "firebase-app.js");
  const fb = await import(FIREBASE_SDK + "firebase-database.js");
  const db = fb.getDatabase(initializeApp({ databaseURL: FIREBASE_DATABASE_URL.trim() }));
  const events = fb.ref(db, "events");

  let clockOffset = 0;          // 本机时钟和服务器差多少毫秒
  fb.onValue(fb.ref(db, ".info/serverTimeOffset"), (snap) => { clockOffset = snap.val() || 0; });
  const serverNow = () => Date.now() + clockOffset;

  const firstConnection = new Promise((resolve) => {
    fb.onValue(fb.ref(db, ".info/connected"), (snap) => {
      onStatus(snap.val() === true);
      if (snap.val() === true) resolve();
    });
  });

  return {
    // 手机页用：发一条。服务器确认收到后才算完成，被规则拒绝会抛错
    send: (event) => fb.push(events, { ...event, at: fb.serverTimestamp() }),

    // 主屏用：只接收"从现在开始"的新消息
    async listen(onEvent) {
      await firstConnection;
      const fromNow = fb.query(events, fb.orderByChild("at"), fb.startAt(serverNow()));
      fb.onChildAdded(fromNow, (snap) => {
        const event = snap.val();
        if (serverNow() - event.at < STALE_MS) onEvent(event);
      }, (err) => {
        console.warn("读取观众消息被拒绝，请检查数据库规则", err);
        onStatus(false);
      });
    },
  };
}
