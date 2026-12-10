// ============================================================
//  realtime.js —— 和 Firebase Realtime Database 通信，主屏和手机页共用
//  数据只有一种：events 下面一条条的弹幕 / 礼物
//    弹幕 { type: "danmu", name: 网名, text: 内容,   at: 服务器时间 }
//    礼物 { type: "gift",  name: 网名, gift: 礼物id, at: 服务器时间 }
// ============================================================

const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/13.4.0/";
const STALE_MS = 15000;         // 断线重连后，超过这么久的旧消息不再播放

const RELAY_SERVER = "https://ntfy.sh/";

function useFirebase() {
  return FIREBASE_DATABASE_URL.trim() !== "";
}

function realtimeConfigured() {
  return useFirebase() || (typeof RELAY_TOPIC === "string" && RELAY_TOPIC.trim() !== "");
}

// 连接数据库。onStatus(true/false) 会在连上、断开时被调用（断线后会自动重连）。
// SDK 在这里才下载，所以就算 Firebase 完全打不开，也不会拖住页面其他部分。
async function connectRealtime(onStatus) {
  if (!useFirebase()) return connectRelay(onStatus);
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


// ---------- 备用通道：ntfy.sh ----------
// 没填 Firebase 时用。手机发一条 = 往 ntfy.sh/房间号 POST 一段 JSON；主屏用 EventSource 收。
// 谁都能往这个房间号发，所以收到后按 database.rules.json 同样的规则检查一遍。

function cleanEvent(raw) {
  let e;
  try { e = JSON.parse(raw); } catch { return null; }
  if (!e || typeof e.name !== "string" || !e.name.trim()) return null;
  const name = e.name.trim().slice(0, 24);
  if (e.type === "danmu" && typeof e.text === "string" && e.text.trim()) return { type: "danmu", name, text: e.text.trim().slice(0, 60) };
  if (e.type === "gift" && typeof e.gift === "string") return { type: "gift", name, gift: e.gift.slice(0, 20) };
  return null;
}

async function connectRelay(onStatus) {
  const url = RELAY_SERVER + encodeURIComponent(RELAY_TOPIC.trim());
  setTimeout(() => onStatus(true), 0);   // 发消息不需要长连接，直接算"已连上"

  return {
    // 手机页用：不加自定义请求头，免得多一次跨域预检
    async send(event) {
      const res = await fetch(url, { method: "POST", body: JSON.stringify(event) });
      if (!res.ok) throw new Error("relay " + res.status);   // 429 = 发得太快
    },

    // 主屏用：只收从现在开始的消息，断线后 EventSource 会自动重连并补上漏掉的
    async listen(onEvent) {
      const source = new EventSource(url + "/sse");
      source.onopen = () => onStatus(true);
      source.onerror = () => onStatus(false);
      source.onmessage = (msg) => {
        let data;
        try { data = JSON.parse(msg.data); } catch { return; }
        if (data.event !== "message") return;
        if (Date.now() - data.time * 1000 > STALE_MS) return;
        const event = cleanEvent(data.message);
        if (event) onEvent(event);
      };
    },
  };
}
