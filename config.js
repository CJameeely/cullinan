// ============================================================
//  config.js —— 所有可调参数都在这里
//  改完保存，刷新浏览器即可生效。
//  标了 ★ 的是最值得在现场测试时调的。
// ============================================================

const CONFIG = {

  // ---------- 语言 ----------
  // 第一次打开时用哪种语言："zh" 中文，"en" 英文。
  // 之后按 L 切换，浏览器会记住上次的选择；网址后加 ?lang=en 或 ?lang=zh 可以强制指定。
  DEFAULT_LANG: "zh",

  // ---------- 文案 ----------
  // zh 和 en 里的条目要一一对应。文字里的 \n 表示换行；{user} {gift} 这类花括号会被自动替换，请保留。
  TEXT: {
    zh: {
      TITLE: "摇出库里南",
      HOST_NAME: "社会摇一哥",      // 左上角主播名
      HOST_AVATAR: "摇",            // 头像里的一个字（也可以放 emoji）
      ENDING: "你已经很努力了，\n库里南还是只差最后一点。", // 结局总结文字

      // 开始界面
      PRESS_START: "按空格开播",
      SWITCH_LANG: "English（L）",   // 切换按钮，写的是"切过去的语言"
      // 直播间
      FANS: "粉丝",
      FOLLOW: "关注",
      GIFTS: "礼物",
      ONLINE: "在线",
      PROGRESS: "距离库里南",
      NOBODY: "主播人呢？站到镜头前来",
      GIFT_CARD: "送出 {gift}",
      GIFT_BANNER: "{user} 送出 {gift}！",
      // 结局
      END_TIME: "摇了",
      END_FANS: "换来粉丝",
      END_GIFTS: "收到礼物",
      AGAIN: "按空格，换下一位主播",
      SECONDS: "{s}秒",
      MINUTES: "{m}分{s}秒",
      // 状态和报错
      LOADING: "正在加载…",
      OPENING_CAMERA: "正在打开摄像头…",
      LOADING_MODEL: "正在加载动作识别模型，第一次会久一点…",
      PLAYER_SEEN: "已看到主播，随时可以开播",
      PLAYER_MISSING: "请站到镜头前，露出上半身和腰",
      ERR_P5: "p5.js 没有加载成功，请检查网络后刷新",
      ERR_ML5: "ml5.js 没有加载成功，请检查网络后刷新",
      ERR_MODEL: "模型加载失败，请检查网络后刷新",
      ERR_NOT_LOCALHOST: "浏览器不允许使用摄像头，请用 http://localhost 打开，不要直接双击文件",
      ERR_DENIED: "摄像头权限被拒绝，请在地址栏左侧允许后刷新",
      ERR_NO_CAMERA: "没有找到摄像头",
      ERR_CAMERA_BUSY: "摄像头被其他程序占用，关掉它们后刷新",
      ERR_CAMERA: "摄像头打不开，请检查连接后刷新",
      STILL_PLAYABLE: "（仍可开播，用 G 键手动加流量）",
      // 选歌和结算
      SONG_LOADING: "正在加载歌曲…",
      SONG_ERROR: "关卡加载失败，请检查 songs 文件夹",
      SONG_INFO: "{time} · {moves} 个动作 · {bpm} BPM",
      COMBO: "连击",
      MAX_COMBO: "最大连击",
      FRESHNESS: "新鲜度",
      END_STRICT: "判定严格度　开场 Perfect 要 {a} 分 → 下播时要 {b} 分",

      // 主屏二维码
      QR_TITLE: "扫码进直播间",
      QR_CONNECTED: "发弹幕、送礼物",
      QR_CONNECTING: "互动连接中…",
      QR_PAUSED: "互动已暂停",
      QR_NEED_URL: "请先在 firebase-config.js 填写部署后的网站地址",
      // 观众手机页
      PHONE_SWITCH_LANG: "English",
      PHONE_CONNECTING: "连接中…",
      PHONE_CONNECTED: "已进入直播间",
      PHONE_OFFLINE: "连不上直播间，换个网络后刷新试试",
      PHONE_NOT_CONFIGURED: "直播间还没开放互动",
      PHONE_YOU_ARE: "你的网名：",
      PHONE_PLACEHOLDER: "说点什么…",
      PHONE_SEND: "发送",
      PHONE_GIFTS: "给主播送礼物",
      PHONE_SENDING: "发送中：",
      PHONE_SENT: "已发送：",
      PHONE_FAILED: "发送失败：",
    },

    en: {
      TITLE: "Shake for\na Cullinan",
      HOST_NAME: "Shehui Shake King",
      HOST_AVATAR: "摇",
      ENDING: "You gave it everything.\nThe Cullinan is still just out of reach.",

      PRESS_START: "Press SPACE to go live",
      SWITCH_LANG: "中文 (L)",
      FANS: "Followers",
      FOLLOW: "Follow",
      GIFTS: "Gifts",
      ONLINE: "Watching",
      PROGRESS: "Road to Cullinan",
      NOBODY: "Where's the host? Step into frame",
      GIFT_CARD: "sent a {gift}",
      GIFT_BANNER: "{user} sent a {gift}!",
      END_TIME: "You shook for",
      END_FANS: "Followers gained",
      END_GIFTS: "Gifts received",
      AGAIN: "Press SPACE for the next host",
      SECONDS: "{s}s",
      MINUTES: "{m}m {s}s",
      LOADING: "Loading…",
      OPENING_CAMERA: "Opening the camera…",
      LOADING_MODEL: "Loading the motion model. The first time takes longer…",
      PLAYER_SEEN: "We can see you. Ready when you are",
      PLAYER_MISSING: "Step into frame so we can see you from the hips up",
      ERR_P5: "p5.js didn't load. Check the network and refresh",
      ERR_ML5: "ml5.js didn't load. Check the network and refresh",
      ERR_MODEL: "The motion model didn't load. Check the network and refresh",
      ERR_NOT_LOCALHOST: "The browser blocked the camera. Open this page from http://localhost, not by double-clicking the file",
      ERR_DENIED: "Camera access was denied. Allow it next to the address bar, then refresh",
      ERR_NO_CAMERA: "No camera found",
      ERR_CAMERA_BUSY: "Another app is using the camera. Close it and refresh",
      ERR_CAMERA: "The camera couldn't be opened. Check the connection and refresh",
      STILL_PLAYABLE: " (You can still go live and add traffic with G)",
      SONG_LOADING: "Loading song…",
      SONG_ERROR: "This song didn't load. Check the songs folder",
      SONG_INFO: "{time} · {moves} moves · {bpm} BPM",
      COMBO: "COMBO",
      MAX_COMBO: "Max combo",
      FRESHNESS: "Hype",
      END_STRICT: "Judging strictness: Perfect needed {a} pts at the start → {b} pts at the end",

      QR_TITLE: "Scan to join",
      QR_CONNECTED: "Send comments and gifts",
      QR_CONNECTING: "Connecting…",
      QR_PAUSED: "Audience paused",
      QR_NEED_URL: "Add your site address in firebase-config.js first",
      PHONE_SWITCH_LANG: "中文",
      PHONE_CONNECTING: "Connecting…",
      PHONE_CONNECTED: "You're in the stream",
      PHONE_OFFLINE: "Can't reach the stream. Try another network and refresh",
      PHONE_NOT_CONFIGURED: "Audience features aren't open yet",
      PHONE_YOU_ARE: "Your username:",
      PHONE_PLACEHOLDER: "Say something…",
      PHONE_SEND: "Send",
      PHONE_GIFTS: "Send the host a gift",
      PHONE_SENDING: "Sending: ",
      PHONE_SENT: "Sent: ",
      PHONE_FAILED: "Not sent: ",
    },
  },

  // ---------- 流程时长（秒） ----------
  // 一局多长由歌曲决定，截断长度见下面的 DANCE.MAX_SONG_SECONDS
  COUNTDOWN_SECONDS: 3,           // 开播倒计时
  ENDING_LOCK_SECONDS: 1.5,       // 结局刚出现时，这段时间内按空格无效，防止误触跳过

  // ---------- 跟跳玩法 ----------
  DANCE: {
    MAX_SONG_SECONDS: 120,        // ★ 歌太长就在这里截断（不循环时最后 2 秒淡出）；0 = 不截断

    // 循环：歌放完从头再来，音乐、示范视频、卡片和判定一起重复，直到下播
    LOOP: true,                   // ★ false = 歌放完就进结局
    LOOP_EXIT_ABSENT_SECONDS: 10, // ★ 玩家离开镜头这么多秒自动下播；0 = 只能按空格 / Esc 下播
    LOOP_DECAY_SECONDS: 90,       // ★ 循环时，流量衰减按开播后多少秒衰减到最低（不循环时按一首歌的长度）
    CARD_LEAD: 4,                 // ★ 卡片提前几秒出现。越大越早预告，但轨道上会越挤
    MUSIC_VOLUME: 0.8,            // 0 ~ 1
    HOLD_LOST_SECONDS: 0.3,       // 手腕等关键点短暂识别不到时，最多沿用几秒前的位置（甩手快、画面糊时常见）
    CAMERA_DELAY: 0.1,            // ★ 摄像头画面比真人慢几秒。调试面板里大家都"慢 0.2 秒"，就加 0.2
    AUDIO_DELAY: 0,               // 声音从蓝牙音箱或投影出来慢几秒；有线音箱填 0
    GOLD_RAIN_COUNT: 90,          // Gold Move 拿到 Perfect 时下多少个礼物
    PLAYER_COLOR: "#19f0ff",      // 玩家骨架（随速度变化见下面的 NEON）
    COACH_COLOR: "#ff3bd4",       // 示范主播骨架
    GOLD_COLOR: "#ffd21f",        // Gold Move 进行中的示范主播

    // 示范框：关卡带参考视频（录制时导入的原视频）就播放真人视频，否则画骨架
    COACH_BOX: { x: 985, y: 112, w: 272, h: 392 },   // 在 1280×720 画面里的位置和大小
    COACH_VIDEO: true,            // ★ false = 有视频也只画骨架
    COACH_VIDEO_FIT: "contain",   // "contain" = 整个画面都放进框里（可能有黑边）；"cover" = 填满框（边缘会被裁掉）
    COACH_VIDEO_SKELETON: false,  // 视频上再叠一层骨架动画（对比识别得准不准）
    COACH_VIDEO_DELAY: 0,         // 视频画面比声音早了就填正数（秒），晚了填负数
  },

  // ---------- 玩家骨架：动得越猛越亮越粗 ----------
  // 每个关节单独算，速度单位是"每秒移动多少个肩宽"。按 D 可以看到当前最快的关节和速度。
  NEON: {
    SLOW_SPEED: 0.8,              // 慢于它 = 最暗最细
    FAST_SPEED: 7,                // ★ 快于它 = 最亮最粗。很难亮起来就调小，随便一动就全亮就调大
    MIN_BRIGHTNESS: 0.35,         // ★ 不动时的亮度，0 ~ 1（0 = 不动就看不见）
    MIN_WIDTH: 0.6,               // 不动时的粗细倍率
    MAX_WIDTH: 2,                 // ★ 最猛时的粗细倍率
    RISE_SECONDS: 0.05,           // 变亮多快
    FADE_SECONDS: 0.3,            // 停下后变暗多慢，越大余辉越长
  },

  // ---------- 判定 ----------
  // 得分 0 ~ 100 = 姿势像不像 × 有没有真的动起来。按 D 可以看到每次判定的细节。
  JUDGE: {
    TIME_TOLERANCE: 0.33,         // ★ 早或晚几秒以内都算对。调大更宽松，但太大时左右跳反也能拿分
    ZERO_DISTANCE: 0.95,          // ★★ 平均差这么多个肩宽 = 0 分。最主要的松紧旋钮：太严就调大（1.0），太松就调小（0.65）
    FULL_DISTANCE: 0.15,          // 平均差这么多以内 = 满分
    ENOUGH_MOTION: 0.5,           // ★ 动作幅度达到示范的几成就算"动起来了"。放不开的人多就调小

    // 从高到低五档。
    //   min       ：★ 至少多少分
    //   traffic   ：流量倍率，也影响在线人数
    //   points    ：舞蹈得分，只用来算星级
    //   gift      ：触发自动礼物的概率
    //   keepsCombo：算不算连击
    RATINGS: [
      { id: "PERFECT", label: "PERFECT", min: 82, traffic: 1.0,  points: 100, gift: 0.9,  keepsCombo: true,  color: "#ffe14a" },
      { id: "SUPER",   label: "SUPER",   min: 66, traffic: 0.75, points: 75,  gift: 0.5,  keepsCombo: true,  color: "#ff5fdc" },
      { id: "GOOD",    label: "GOOD",    min: 50, traffic: 0.5,  points: 50,  gift: 0.2,  keepsCombo: true,  color: "#4df2ff" },
      { id: "OK",      label: "OK",      min: 33, traffic: 0.2,  points: 25,  gift: 0,    keepsCombo: false, color: "#a8ff78" },
      { id: "X",       label: "X",       min: 0,  traffic: 0,    points: 0,   gift: 0,    keepsCombo: false, color: "#ff4b5c" },
    ],
    GOLD_TRAFFIC: 3,              // ★ Gold Move 的流量倍率
    GOLD_POINTS: 2,               // Gold Move 的得分倍率
    STARS: [0.15, 0.3, 0.45, 0.6, 0.78], // 得分占满分的比例，依次对应 1 ~ 5 星
    COMBO_STEP: 5,                // 每连击几次，弹幕起哄一次
    MISS_STREAK: 2,               // 连续几个 X 开始嘲讽、掉人

    // DTW 比较时各关键点的权重，0 = 不比。body 是整个人的左右上下移动（扭胯、踏步靠它）
    WEIGHTS: {
      left_wrist: 1,      right_wrist: 1,
      left_elbow: 0.8,    right_elbow: 0.8,
      left_shoulder: 0.7, right_shoulder: 0.7,
      left_hip: 0.3,      right_hip: 0.3,
      body: 1,
    },

    // 下面这些一般不用动
    FOCUS: 0.6,                   // 示范里动得多的部位额外加重多少（0 = 完全按上面的权重）
    BODY_SHAPE_FIX: 0.5,          // 修正几成体型差异（胳膊长短、站姿）
    SMALL_MOVE_EASE: 0.35,        // 小动作（抖肩）的距离标准缩到几成；抖肩总是拿不到分就调大
    MIN_REF_SPEED: 0.3,           // 示范里慢于这个速度的部位，不要求玩家动
    JITTER_SPEED: 0.35,           // 识别抖动，扣掉不算幅度
    SAMPLE_FPS: 15,               // 比较时每秒取几帧
  },

  // ---------- 摄像头与模型 ----------
  CAMERA: {
    WIDTH: 1280,
    HEIGHT: 720,
    // 外接摄像头时填设备名称里的一段文字，比如 "Logitech"；留空用系统默认摄像头
    DEVICE_NAME: "",
  },
  MODEL: {
    // "SINGLEPOSE_LIGHTNING"：单人，最快（默认）
    // "SINGLEPOSE_THUNDER"  ：单人，更准但更慢
    // "MULTIPOSE_LIGHTNING" ：多人，会选画面里最大的那个人；背景总有人干扰时用
    TYPE: "SINGLEPOSE_LIGHTNING",
    // 留空 = 从网上下载模型。想用本地模型就填路径，比如 "assets/movenet/model.json"
    // （同一文件夹里还要有它配套的 .bin 文件，且型号要和上面的 TYPE 一致）
    URL: "",
  },

  // ---------- 动作识别 ----------
  // 运动量的单位：所有关键点的移动速度之和，以"每秒移动多少个肩宽"计。
  // 按 D 打开调试面板可以看到实时数值。
  MOTION: {
    MIN_CONFIDENCE: 0.2,          // ★ 关键点置信度低于它就忽略。光线差、识别断断续续时可降到 0.2
    SMOOTH_SECONDS: 0.4,          // 指数移动平均的时间常数。越大越稳、越小越跟手
    DEAD_ZONE: 0.5,               // 单个点慢于这个速度算抖动，不计入（站着不动还涨数就调大）
    MAX_SPEED: 25,                // 单个点快于这个速度算识别跳点，不计入
    LOW: 6,                       // 高于它才计入结局的"摇了多久"
  },

  // ---------- 流量 ----------
  // 每次判定的流量 = PER_SONG ÷ 动作总数 × 评级倍率 ×（Gold 倍率）× 衰减系数
  TRAFFIC: {
    PER_SONG: 2600,               // ★ 总灵敏度。进度条涨得太慢就调大，太快就调小
    FANS_PER_UNIT: 60,            // 1 点流量换多少粉丝
    MONEY_PER_UNIT: 3,            // 1 点流量换多少元小额礼物（大礼物另算，见 GIFTS）

    ONLINE_BASE: 12,              // 没人看时的在线人数
    ONLINE_PEAK: 30000,           // 开场一直拿 Perfect 时，在线人数会趋向的值
    MISS_LEAVE: 0.25,             // 连续 X 时，每多一个 X 立刻走掉几成观众
    ONLINE_SMOOTH_SECONDS: 3,     // 在线人数变化的快慢，越大越迟钝
  },

  // ---------- 边际递减曲线 ----------
  // x = 歌曲进行到的比例（0 = 刚开播，1 = 结束），算出的系数从 1 降到 FLOOR。
  //   "exp"     ：一开始就快速下跌，然后拖很长的尾巴（默认）
  //   "sigmoid" ：先维持高位，到 MIDPOINT 附近突然断崖
  //   "linear"  ：匀速下降
  DECAY: {
    SHAPE: "exp",
    FLOOR: 0.03,                  // 最低剩多少（0.03 = 后期同样卖力只剩 3% 的收益）
    EXP_RATE: 4,                  // ★ 只对 exp 有效。越大跌得越早越狠（2 温和，4 明显，7 很残酷）
    MIDPOINT: 0.45,               // 只对 sigmoid 有效：断崖出现的位置
    STEEPNESS: 14,                // 只对 sigmoid 有效：断崖有多陡
  },

  // ---------- 新鲜感衰退：观众看腻了，判定越来越严 ----------
  // 和上面的流量衰减叠加：衰减让同样的评级换到的流量变少，新鲜感让同样的动作拿到的评级变低。
  // 加严 = 每一档评级的分数门槛（JUDGE.RATINGS 的 min）都抬高这么多分。一档大约差 16 分。
  FRESHNESS: {
    ENABLED: true,                // false = 关掉这个机制
    SHAPE: "ease-in",             // 整体加严的曲线："linear" 匀速；"ease-in" 前面慢后面快；"ease-out" 前面快后面慢
    END_PENALTY: 16,              // ★ 直播到最后整体加严多少分（16 ≈ 低一档：原本的 Perfect 变 Super）
                                  //   "最后"的时间点和流量衰减一样：循环时是 DANCE.LOOP_DECAY_SECONDS，不循环时是一首歌的长度
    REPEAT_PENALTY: 2,            // ★ 同一个动作每重复一次，额外加严多少分（按动作名认，同名 = 同一个动作；循环播放的下一遍也算重复）
    MAX_PENALTY: 20,              // ★ 两种加严加起来最多多少分。保证认真跳的人后期仍能拿 Good（Good 门槛最多 50 + 20 = 70）
    MAX_THRESHOLD: 96,            // 任何门槛都不超过这个分数，所以 Perfect 永远理论上拿得到
    BORED_FROM: 0.6,              // 新鲜度低于它，闲聊弹幕开始出现"看腻了"
    BORED_RATIO: 0.75,            // 新鲜度到 0 时，闲聊弹幕里有多大比例是"看腻了"
    ONLINE_MIN: 0.45,             // ★ 新鲜度到 0 时，在线人数的目标值只剩这个比例（缓慢下滑）
    DISPLAY_SMOOTH_SECONDS: 1.5,  // 新鲜度指示条变化的平滑时间
  },

  // ---------- 进度条 ----------
  PROGRESS: {
    MAX: 99,                      // 上限，永远到不了 100
    // ★ 累计流量到这个数时进度约 74%，2 倍约 88%，4 倍约 95%。越大越难涨
    TRAFFIC_SCALE: 150,
  },

  // ---------- 弹幕 ----------
  DANMU: {
    OPENING_SECONDS: 10,          // 开播后这段时间用"刚开播"语料
    LATE_FROM: 0.6,               // 直播进行到 60% 后进入"后期"语料
    LATE_RATIO: 0.6,              // 后期有多大比例用"后期"语料，其余仍按跳得好坏走
    // 下面是闲聊弹幕的频率；对判定的反应是即时的，不受它限制
    INTERVAL_FAST: 1.2,           // 流量最好时，几秒一条
    INTERVAL_SLOW: 2.6,           // 流量见底时，几秒一条
    MAX_LINES: 6,                 // 屏幕上最多同时几条
  },

  // ---------- 礼物特效 ----------
  GIFTS: {
    // 触发概率在 JUDGE.RATINGS 的 gift
    INTERVAL_FAST: 1.5,           // 流量最好时，两次礼物至少隔几秒
    INTERVAL_SLOW: 7,             // 流量见底时，至少隔几秒
    // name      ：中英文礼物名
    // price     ：计入礼物总价值（元）
    // weight    ：抽中的相对概率
    // minDecay  ：衰减系数低于它就不再出现，所以后期只剩小礼物
    // big       ：true 会有横穿屏幕的大横幅
    LIST: [
      { name: { zh: "小心心", en: "Heart" }, icon: "💗", price: 1,    weight: 30, minDecay: 0 },
      { name: { zh: "玫瑰", en: "Rose" }, icon: "🌹", price: 5,    weight: 25, minDecay: 0 },
      { name: { zh: "啤酒", en: "Beer" }, icon: "🍺", price: 20,   weight: 20, minDecay: 0.12 },
      { name: { zh: "墨镜", en: "Pair of Shades" }, icon: "🕶️", price: 99,   weight: 15, minDecay: 0.2 },
      { name: { zh: "跑车", en: "Sports Car" }, icon: "🏎️", price: 520,  weight: 8,  minDecay: 0.3, big: true },
      { name: { zh: "火箭", en: "Rocket" }, icon: "🚀", price: 1314, weight: 4,  minDecay: 0.4, big: true },
    ],
  },

  // ---------- 观众手机互动 ----------
  // Firebase 的连接信息不在这里，在 firebase-config.js
  AUDIENCE: {
    DANMU_COOLDOWN: 3,            // 每部手机隔几秒能发下一条弹幕
    DANMU_MAX_LENGTH: 40,         // 弹幕最长多少字（数据库规则的上限是 60）
    MIN_DECAY: 0.3,               // ★ 观众礼物的流量也会递减，但最低保留这个比例
    // id       ：内部编号，只用英文，不要重复
    // price    ：计入礼物总价值（元）
    // traffic  ：★ 带来多少流量（涨粉和进度条）。人多时进度冲太快就调小
    // online   ：瞬间涌入多少在线人数（之后会回落）
    // cooldown ：★ 每部手机隔几秒能再送一次，防止刷屏
    // level    ：特效档位 1 ~ 4，越大越夸张；3 以上会震动画面
    GIFTS: [
      { id: "heart",    name: { zh: "比个心",     en: "Big Heart" },       icon: "💖", price: 1,    traffic: 3,  online: 800,   cooldown: 4,  level: 1 },
      { id: "duck",     name: { zh: "冲鸭",       en: "Go-Go Duck" },      icon: "🦆", price: 15,   traffic: 8,  online: 3000,  cooldown: 10, level: 2 },
      { id: "rocket",   name: { zh: "穿云大火箭", en: "Cloud Rocket" },    icon: "🚀", price: 666,  traffic: 20, online: 12000, cooldown: 25, level: 3 },
      { id: "carnival", name: { zh: "社会嘉年华", en: "Shehui Carnival" }, icon: "🎡", price: 3000, traffic: 45, online: 50000, cooldown: 60, level: 4 },
    ],
  },

  // ---------- 现场补救（G 键） ----------
  BOOST: {
    TRAFFIC: 15,                  // ★ 按一次加多少流量（不受衰减影响）
    ONLINE: 3000,                 // 同时涌入多少在线人数（之后会慢慢回落）
  },
};
