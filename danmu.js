// ============================================================
//  danmu.js —— 弹幕语料
//  目前都是示例，之后整段替换成从真实视频里整理的语料即可。
//  格式：每条用英文双引号包起来，后面加英文逗号。每档条数不限，至少 1 条。
//  中文（zh）和英文（en）各有四档，两边条数不用一样，也不用逐条对应。
// ============================================================

const DANMU = {

  // ==================== 中文弹幕 ====================
  zh: {
    // ---------- 第 1 档：刚开播 ----------
    // 出现时机：开播后前几秒（config.js 的 DANMU.OPENING_SECONDS）
    opening: [
      "来了来了",
      "第一！",
      "主播今天摇啥",
      "刚进来，这是干嘛的",
      "音乐起！",
      "前排占座",
    ],

    // ---------- 第 2 档：跳得不错 ----------
    // 出现时机：判定 Good / Super，以及之后的闲聊
    hard: [
      "老铁666",
      "这腰没谁了",
      "摇起来！！",
      "社会社会",
      "主播是真卖力啊",
      "给主播点点关注",
      "这节奏绝了",
      "库里南在路上了",
    ],

    // ---------- 第 3 档：摇得不够 ----------
    // 出现时机：判定 X，以及之后的闲聊
    lazy: [
      "就这？",
      "没吃饭吗",
      "主播卡了？",
      "动起来啊",
      "我奶奶都比你能摇",
      "这也想要库里南",
    ],

    // ---------- 第 4 档：后期边际递减 ----------
    // 出现时机：直播进行到 DANMU.LATE_FROM 之后，不管多卖力
    late: [
      "看腻了",
      "划走了",
      "又是这套",
      "隔壁摇得更好",
      "还没摇到库里南啊",
      "散了散了",
      "取关了",
    ],

    // ---------- 新鲜感衰退：观众看腻了 ----------
    // 出现时机：新鲜度低于 FRESHNESS.BORED_FROM 后越来越多；重复的动作判完也会触发
    bored: [
      "看腻了",
      "又是这个动作",
      "没新意",
      "划走了",
      "这个梗玩烂了",
      "能不能换个动作",
      "第几遍了",
      "困了",
      "刚才不是跳过了吗",
      "主播没活了",
    ],

    // ---------- 即时反应（判定出来马上发；{n} 会换成次数）----------
    perfect: [            // 判定 Perfect
      "完美！！",
      "这也太标准了",
      "复制粘贴级别",
      "专业的来了",
      "这一下有东西",
    ],
    combo: [              // 每连击 JUDGE.COMBO_STEP 次
      "{n}连了！！",
      "{n}连击 稳如老狗",
      "别断别断！已经{n}个了",
      "{n}连 主播封神",
    ],
    gold: [               // Gold Move 拿到 Perfect
      "全体起立！！！",
      "礼物刷起来！！",
      "这一下值一个轮胎",
      "名场面 已录屏",
    ],
    streak: [             // 连续 X
      "连错{n}个了哥",
      "主播是在做广播体操？",
      "退钱",
      "别摇了 看着心疼",
      "走了走了",
    ],
  },

  // ==================== 英文弹幕 ====================
  // 四档的出现时机和中文完全一样
  en: {
    // ---------- 第 1 档：刚开播 ----------
    opening: [
      "just got here",
      "FIRST!",
      "what are we shaking today",
      "wait what is this stream",
      "drop the beat!!",
      "front row seat",
    ],

    // ---------- 第 2 档：跳得不错 ----------
    hard: [
      "666 bro",
      "that waist is UNREAL",
      "SHAKE IT!!",
      "certified shehui legend",
      "host is working overtime fr",
      "everybody hit follow",
      "the rhythm is insane",
      "Cullinan is on its way",
    ],

    // ---------- 第 3 档：摇得不够 ----------
    lazy: [
      "that's it?",
      "did you skip lunch?",
      "is the stream frozen?",
      "MOVE",
      "my grandma shakes harder",
      "and you want a Cullinan?",
    ],

    // ---------- 第 4 档：后期边际递减 ----------
    late: [
      "seen it already",
      "*scrolls away*",
      "same old routine",
      "the stream next door is better",
      "still no Cullinan huh",
      "ok show's over",
      "unfollowed",
    ],

    // ---------- 新鲜感衰退 ----------
    bored: [
      "boring",
      "this move AGAIN",
      "nothing new",
      "*scrolls away*",
      "this meme is dead",
      "switch it up already",
      "how many times now",
      "zzz",
      "didn't we just see this",
      "host is out of ideas",
    ],

    // ---------- 即时反应（{n} 会换成次数）----------
    perfect: [
      "FLAWLESS",
      "copy-paste precision",
      "ok a professional",
      "that one was clean",
      "textbook!!",
    ],
    combo: [
      "{n} in a row!!",
      "{n} combo, rock solid",
      "don't drop it!! that's {n}",
      "{n} combo, legend status",
    ],
    gold: [
      "EVERYBODY STAND UP",
      "SEND THE GIFTS!!",
      "that move paid for one tire",
      "clipped it, iconic",
    ],
    streak: [
      "that's {n} misses in a row",
      "is this morning exercise class?",
      "refund please",
      "stop, it hurts to watch",
      "ok I'm out",
    ],
  },
};

// 随机抽的观众昵称（弹幕和礼物共用）
const DANMU_USERS = {
  zh: [
    "东北老铁", "小李飞刀", "精神小伙阿杰", "用户83920174", "奔跑的五花肉",
    "午夜烧烤摊", "爱笑的眼睛", "隔壁老王", "不吃香菜", "县城贵公子",
    "用户50718326", "风吹麦浪", "大哥别走", "一路向北",
  ],
  en: [
    "DongbeiBro", "flying_dagger_li", "spiritguy_ajie", "user83920174", "runningporkbelly",
    "midnight_bbq", "smiling_eyes", "wang_next_door", "nocilantro", "countyprince",
    "user50718326", "wheat_in_wind", "bigbro_dontgo", "northbound",
  ],
};

// 真人观众扫码进来时随机分配的网名 = front + back + 两位数字，比如"社会紧身裤37"
const AUDIENCE_NAMES = {
  zh: {
    front: ["东北", "社会", "县城", "午夜", "暴躁", "佛系", "精神", "隔壁", "奔跑的", "爱笑的", "村口", "一米八的"],
    back: ["老铁", "五花肉", "摇王", "紧身裤", "豆豆鞋", "烧烤摊", "小钢炮", "靓仔", "大金链", "榜一", "保温杯", "拖拉机"],
  },
  en: {
    front: ["Shehui", "Midnight", "Dongbei", "Angry", "Chill", "Running", "Smiling", "County", "Village", "Lucky"],
    back: ["Bro", "PorkBelly", "Shaker", "SkinnyJeans", "Loafers", "BBQ", "GoldChain", "TopFan", "Thermos", "Tractor"],
  },
};
