// 欧美聚合 stream 资源模块 for REX (lai_stream_western_agg v1.0.2)
// 1.0.1（2026-11-30）：Pornhub 腿换成 1.0.6（砍 "@@PH:720p" 集链接后缀、
//   直连 0 行时走标题搜索兜底）；框架门控加直连例外——App 传集对象时
//   标题只有 "720p" 一个词元，旧门控直接拦掉整包，Pornhub 腿连直连解析
//   的机会都没有，现在带 view_video.php 地址时放行。
// 1.0.2（2026-12-01）：去掉第 9 条腿（用户令；那条是 JAV 站，
//   欧美标题下基本回 []，VM 里一直回 0）。8 腿。
// 按标题聚合 8 个欧美源站的播放行（1.0.0 首版 9 腿，1.0.2 去一条）：
//   XVideos、Eporner、Xnxx、PimpBunny、Beeg、Pornhub、YesPorn、4kPorno。
// 各腿逻辑原样取自对应的 stream 模块（见腿前缀：xvd_/epo_/xnx_/pbn_/
// beg_/phb_/ysp_/fkp_），只改名防冲突、不改行为；聚合层只做三件事：
//   ① 8 腿并行跑（总耗时 = 最慢那条腿），单腿失败不影响其他腿；
//   ② 同地址去重；同片多源都保留（各家行名自带源名）；最多 24 行；
//   ③ 按清晰度排（1080p 在前，档位未知的自适应行保留排后）。
// 欧美标题没有番号、没有无码档位，故不做番号门控、不做档位排序；
// 只有标题词元 ≥2 个才跑腿（纯番号标题请走 JAV聚合）。
// 纯 JS，无 setTimeout/TextDecoder/Buffer；全部取数包 try/catch。

WidgetMetadata = {
  id: "lai_stream_western_agg",
  title: "欧美聚合",
  version: "1.0.2",
  requiredVersion: "0.0.1",
  description: "欧美聚合 stream：按标题聚合 XVideos、Eporner、Xnxx、PimpBunny、Beeg、Pornhub、YesPorn、4kPorno 播放源（无匹配返回空）",
  author: "lai",
  site: "https://www.pornhub.com",
  globalParams: [],
  modules: [
    {
      id: "loadResource",
      title: "欧美聚合播放源",
      description: "详情页聚合播放资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: []
    }
  ],
  search: {
    title: "搜索",
    functionName: "search",
    params: [{ name: "keyword", title: "关键词", type: "input" }, { name: "page", title: "页码", type: "page" }]
  }
};

// ---- 聚合框架（本文件独有；各腿逻辑在文件后半部分，前缀区分） ----

function waggTextOf(params) {
  var parts = [];
  function grab(v, depth) {
    if (v == null || depth > 4) return;
    if (typeof v === "string") { parts.push(v); return; }
    if (typeof v !== "object") return;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) grab(v[i], depth + 1); return; }
    var keys = ["title", "seriesName", "description", "id", "link", "url", "videoUrl", "item", "name"];
    for (var k = 0; k < keys.length; k++) { if (v[keys[k]] !== undefined) grab(v[keys[k]], depth + 1); }
  }
  grab(params, 0);
  return parts.join(" ");
}

// 标题内容词元：只看标题类字段（title/seriesName/description/name），
// 不看 id/link/url——AVDB 的行 id 是 "row:<番号>:<标题>" 形式，
// 里面的 "row" 会被当成内容词，让纯番号标题骗过门控。
// 去厂牌/日期前缀，去标点，去停用词与纯数字。
// ≥2 个才值得跑腿；纯番号（SSIS-001 这类）只剩 1 个词元，不跑。
function waggTokensOf(params) {
  var parts = [];
  function grab(v, depth) {
    if (v == null || depth > 4) return;
    if (typeof v === "string") { parts.push(v); return; }
    if (typeof v !== "object") return;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) grab(v[i], depth + 1); return; }
    var keys = ["title", "seriesName", "description", "name"];
    for (var k = 0; k < keys.length; k++) { if (v[keys[k]] !== undefined) grab(v[keys[k]], depth + 1); }
  }
  grab(params, 0);
  var s = parts.join(" ");
  s = s.replace(/^[A-Za-z0-9]+[.\s]\d{2,4}[.\s]\d{1,2}[.\s]\d{1,2}\s+/, " ");
  var toks = String(s).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  var stop = { the: 1, a: 1, an: 1, and: 1, of: 1, in: 1, on: 1, for: 1, with: 1, to: 1 };
  var out = [];
  var seenTok = {};
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (w.length >= 3 && !stop[w] && !/^\d+$/.test(w) && !seenTok[w]) { seenTok[w] = 1; out.push(w); }
  }
  return out;
}

// 清晰度高度；-1 = 行名里没写档位（自适应等）。
function waggQualityOf(name) {
  var n = String(name || "");
  var m = n.match(/(\d{3,4})\s*p\b/i);
  if (m) return parseInt(m[1], 10);
  if (/FHD/i.test(n)) return 1080;
  if (/原画/.test(n)) return 1080;
  return -1;
}

// 直连例外：集对象里标题只有 "720p" 时词元门控会拦掉整包，但它带的
// view_video.php 地址能让 Pornhub 腿直接解析，值得放行。
function waggHasDirectLink(params) {
  var found = false;
  (function scan(x, depth) {
    if (found || x == null || depth > 4) return;
    if (typeof x === "string") { if (/pornhub\.com\/view_video\.php/i.test(x)) found = true; return; }
    if (typeof x !== "object") return;
    if (Array.isArray(x)) { for (var i = 0; i < x.length && !found; i++) scan(x[i], depth + 1); return; }
    var keys = ["videoUrl", "link", "url", "id", "item"];
    for (var k = 0; k < keys.length && !found; k++) { if (x[keys[k]] != null) scan(x[keys[k]], depth + 1); }
    if (!found) { for (var kk in x) { if (keys.indexOf(kk) < 0 && x[kk] != null) { scan(x[kk], depth + 1); if (found) break; } } }
  })(params, 0);
  return found;
}

var WAGG_LEGS = [
  { name: "XVideos", fn: xvd_loadResource },
  { name: "Eporner", fn: epo_loadResource },
  { name: "Xnxx", fn: xnx_loadResource },
  { name: "PimpBunny", fn: pbn_loadResource },
  { name: "Beeg", fn: beg_loadResource },
  { name: "Pornhub", fn: phb_loadResource },
  { name: "YesPorn", fn: ysp_loadResource },
  { name: "4kPorno", fn: fkp_loadResource }
];

async function waggRows(params) {
  try {
    params = params || {};
    var toks = waggTokensOf(params);
    if (toks.length < 2 && !waggHasDirectLink(params)) return [];
    // 集对象：标题只剩 "720p" 这类档位词，标题腿拿它当搜索词会误配
    // （Xnxx 搜 "720p" 回的全是带 720p 后缀的无关片），只跑能直连的 Pornhub 腿。
    var legsToRun = WAGG_LEGS;
    if (toks.length < 2) {
      legsToRun = WAGG_LEGS.filter(function (l) { return l.name === "Pornhub"; });
    }
    var settled = await Promise.all(legsToRun.map(function (leg) {
      return Promise.resolve().then(function () { return leg.fn(params); }).then(function (rows) {
        return Array.isArray(rows) ? rows : [];
      }).catch(function () { return []; });
    }));
    var tagged = [];
    for (var i = 0; i < settled.length; i++) {
      var rows = settled[i];
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j] || {};
        if (!r.url || typeof r.url !== "string") continue;
        var q = waggQualityOf(r.name || "");
        tagged.push({ row: r, quality: q < 0 ? 0 : q, isApp: r.playerType === "app" });
      }
    }
    tagged.sort(function (a, b) {
      if (a.isApp !== b.isApp) return a.isApp ? 1 : -1;
      return b.quality - a.quality;
    });
    var out = [];
    var seen = {};
    for (var k = 0; k < tagged.length && out.length < 24; k++) {
      var u = tagged[k].row.url;
      if (seen[u]) continue;
      seen[u] = 1;
      out.push(tagged[k].row);
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function loadResource(params) {
  return await waggRows(params || {});
}

async function search(params) {
  try {
    params = params || {};
    var wd = String(params.keyword || params.wd || "");
    if (!wd) return [];
    var rows = await waggRows(params);
    return rows.map(function (r, i) {
      return {
        id: r.url,
        type: "url",
        title: r.name || ("欧美聚合 " + (i + 1)),
        link: r.url,
        videoUrl: r.url,
        playerType: r.playerType || "system",
        customHeaders: r.customHeaders,
        mediaType: "movie"
      };
    });
  } catch (e) {
    return [];
  }
}

// ---- 各腿逻辑（原样取自对应 stream 模块，只加前缀防冲突） ----

var xvd_BASE = "https://www.xvideos.com";

var xvd_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";


function xvd_t(v) {
  return String(v == null ? "" : v).trim();
}


function xvd_decodeHtml(s) {
  var r = xvd_t(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  r = r.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); });
  r = r.replace(/&#x([0-9a-fA-F]+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
  return r;
}


function xvd_pageHeaders() {
  return {
    "User-Agent": xvd_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": xvd_BASE + "/"
  };
}


function xvd_playHeaders() {
  return {
    "User-Agent": xvd_UA,
    "Referer": xvd_BASE + "/"
  };
}


async function xvd_fetchText(url) {
  try {
    var res = await Widget.http.get(url, { headers: xvd_pageHeaders() });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return body || "";
  } catch (e) {
    return "";
  }
}


function xvd_absUrl(href) {
  var s = xvd_t(href);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === "/") return xvd_BASE + s;
  return xvd_BASE + "/" + s;
}

// 标题拉丁词元：拉丁/数字词 >=3 字符，去重（PimpBunny stream 同款）

function xvd_nameTokensOf(text) {
  var t2 = String(text || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var seen = {};
  return toks.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
}

// 1.0.1 从严：内容词 = 标题词元去 studio/停用词/年份；studio 只进搜索词，不进匹配。

var xvd_TITLE_STOPWORDS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "vol": 1, "episode": 1, "ep": 1, "part": 1 };

function xvd_contentTokensOf(text, titleText) {
  var toks = xvd_nameTokensOf(text);
  var out = [], seen = {};
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (xvd_TITLE_STOPWORDS[w]) continue;
    if (/^\d+$/.test(w)) continue;
    if (seen[w]) continue; seen[w] = 1; out.push(w);
  }
  var m = String(titleText || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (m) {
    var studio = m[1].toLowerCase();
    out = out.filter(function (w) { return w !== studio; });
  }
  return out;
}
// 演员词元：描述里“、”连接的演员段中、出现在标题内容词里的词元（仅标题里有演员名时才作硬要求）。

function xvd_actorTokensFromDesc(desc, titleToks) {
  var out = [];
  var parts = String(desc || "").split(/ · /);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("、") < 0) continue;
    var toks = xvd_nameTokensOf(parts[i]);
    for (var j = 0; j < toks.length; j++) {
      if (titleToks.indexOf(toks[j]) >= 0 && out.indexOf(toks[j]) < 0) out.push(toks[j]);
    }
  }
  return out;
}

// ===== 1.0.3 统一相关性口径（全模块同一份，改这里就等于全改）=====
// 1.0.2 的「泛词只凑数」有两处硬伤：① 泛词表收得太宽（dripping/wet/cutie/
// bbc 都在里面），整条标题全是泛词时强词数为 0，同一部片反被判不匹配；
// ② 只要命中 3 个词元就过，同厂牌异片（"Me and My Best Friend" 撞
// "Best Friend Older Cock Temptation"）照样串台。1.0.3 改成「标题侧词元
// 覆盖率」判定，并保留归一后完全一致 / 长短语两条直通分支。

var xvd_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };

// 泛词：只留没有辨识度的虚词与极泛词。dripping/wet/cutie/bbc/ultimate/
// seductress 这类承担片名辨识作用的词一律算强词。

var xvd_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };

// 日期形（Studio.YYYY.MM.DD / 17.08.13 / 2026）不是内容词，先剥掉再切词，
// 免得候选标题省掉日期时覆盖率被拉低；但「Episode 3」这种集数要保留。

function xvd_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function xvd_relTokensOf(text) {
  var s = xvd_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || xvd_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function xvd_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

// 词元近似相等：相同 / 互为前缀且都 ≥4 字符 / 单复数差异

function xvd_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}

// 唯一相关性出口。tokens 应传「标题侧」词元（ctx.matchTokens），
// hay 为候选标题（可带 slug/番号）。
//   ① 归一后完全一致 → 命中（同一部片只差标点/大小写/全半角）
//   ② 标题侧词元覆盖 100% → 命中（候选多了女优名/厂牌前缀也认；
//      纯泛词标题须 ≥3 词元，否则「Best Friend」两个字就能撞整片库）
//   ③ 覆盖 ≥80% 且 ≥2 个强词命中 → 命中（站点换了少量词的同一部片）
//   ④ 其余一律否——不设「连续短语命中即过」的捷径：候选多一个集数/年份
//      数字时，短语照样能中，"Crash And Burn Episode 2" 会撞 Episode 3。

function xvd_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = xvd_relNorm(tl);
  if (hayNorm && hayNorm === xvd_relNorm(a.join(" "))) return true;
  var b = xvd_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (xvd_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!xvd_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  // 1.0.4：短标题（≤5 词元）光靠泛词凑满覆盖率仍会串台——实测
  // "Me and My Best Friend" 命中 XVideos 的 "... My best friend ..."（强词只有
  // blacked→black 前缀一项）。既然词元少，就要求至少 2 个强词才算同一部片。
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function xvd_itemRelevant(title, tokens, actorToks) {
  return xvd_relMatch(title, tokens, actorToks);
}

// 列表解析（纯正则，不用 Widget.html）：
// 卡片形如 <p class="title"><a href="/video.xxx/slug" title="标题"

function xvd_parseList(html) {
  var out = [];
  if (!html) return out;
  var seen = {};
  var re = /<p class="title"><a href="(\/video[^"]+)" title="([^"]+)"/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var link = xvd_absUrl(m[1]);
    var title = xvd_decodeHtml(m[2]);
    if (!link || !title || seen[link]) continue;
    seen[link] = 1;
    out.push({ title: title, link: link });
    if (out.length >= 60) break;
  }
  if (!out.length) {
    var re2 = /<a href="(\/video\.[^"]+)"[^>]*title="([^"]{2,200})"/g;
    while ((m = re2.exec(html)) !== null) {
      var link2 = xvd_absUrl(m[1]);
      var title2 = xvd_decodeHtml(m[2]);
      if (!link2 || !title2 || seen[link2]) continue;
      seen[link2] = 1;
      out.push({ title: title2, link: link2 });
      if (out.length >= 60) break;
    }
  }
  return out;
}


async function xvd_searchXvideos(query) {
  try {
    var html = await xvd_fetchText(xvd_BASE + "/?k=" + encodeURIComponent(query) + "&p=0");
    return xvd_parseList(html);
  } catch (e) {
    return [];
  }
}

// 详情页提取播放信息（参考模块 extractVideo 的纯正则版）：
// setVideoHLS / setVideoUrlHigh / setVideoUrlLow / ld+json contentUrl

function xvd_extractVideo(html) {
  var info = { title: "", pic: "", hls: "", high: "", low: "", mp4: "" };
  var grab = function (re) {
    var m = String(html || "").match(re);
    return m ? m[1] : "";
  };
  info.title = grab(/setVideoTitle\(['"](.*?)['"]\)/);
  if (!info.title) info.title = grab(/"name"\s*:\s*"([^"]+)"/);
  info.pic = grab(/setThumbUrl\(['"](.*?)['"]\)/);
  info.hls = grab(/setVideoHLS\(['"](.*?)['"]\)/);
  info.high = grab(/setVideoUrlHigh\(['"](.*?)['"]\)/);
  info.low = grab(/setVideoUrlLow\(['"](.*?)['"]\)/);
  info.mp4 = grab(/"contentUrl"\s*:\s*"([^"]+)"/);
  return info;
}

// HLS 主清单取全部变体（参考模块 pickAllQualities 同款）

async function xvd_pickAllQualities(masterUrl) {
  try {
    var res = await Widget.http.get(masterUrl, { headers: xvd_pageHeaders() });
    var text = res && res.data != null ? String(res.data) : "";
    if (!/#EXT-X-STREAM-INF/i.test(text)) return [];
    var dir = masterUrl.slice(0, masterUrl.lastIndexOf("/") + 1);
    var lines = text.split(/\r?\n/);
    var out = [];
    var seen = {};
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
      var uri = "";
      for (var j = i + 1; j < lines.length; j++) {
        var tt = lines[j].trim();
        if (tt) { uri = tt; break; }
      }
      if (!uri) continue;
      var rm = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      var bm = line.match(/BANDWIDTH=(\d+)/i);
      var h = rm ? parseInt(rm[2], 10) : 0;
      var bw = bm ? parseInt(bm[1], 10) : 0;
      var url = /^https?:\/\//i.test(uri) ? uri : dir + uri.replace(/^\.\//, "");
      if (!url || seen[url]) continue;
      seen[url] = 1;
      out.push({ h: h, bw: bw, url: url, name: h > 0 ? (h + "p") : (bw > 0 ? (Math.round(bw / 1000) + "kbps") : "自适应") });
    }
    out.sort(function (a, b) { return (b.h - a.h) || (b.bw - a.bw); });
    return out;
  } catch (e) {
    return [];
  }
}

// 全部播放档位：HLS 有变体时每变体一档；无 HLS 时 High/Low mp4 各作一档，
// 再无则 ld+json contentUrl 单档（参考模块 resolvePlayUrls 同款）

async function xvd_resolvePlayUrls(html) {
  var info = xvd_extractVideo(html);
  if (info.hls) {
    var vars = await xvd_pickAllQualities(info.hls);
    if (vars.length) return vars;
    return [{ name: "自适应", url: info.hls }];
  }
  var out = [];
  var seen = {};
  var defs = [
    { name: "High", url: info.high },
    { name: "Low", url: info.low },
    { name: "MP4", url: info.mp4 }
  ];
  for (var i = 0; i < defs.length; i++) {
    if (!defs[i].url || seen[defs[i].url]) continue;
    seen[defs[i].url] = 1;
    out.push({ name: defs[i].name, url: defs[i].url });
  }
  return out;
}

// 解析一部 XVideos 视频为可播行（最多 3 档，高→低）

async function xvd_resolveVideo(link, shortTitle) {
  try {
    var html = await xvd_fetchText(link);
    if (!html) return [];
    var variants = await xvd_resolvePlayUrls(html);
    variants = variants.slice(0, 3);
    var rows = [];
    for (var i = 0; i < variants.length; i++) {
      rows.push({ name: "XVideos · " + variants[i].name + (shortTitle ? " · " + shortTitle : ""), url: variants[i].url, playerType: "system", customHeaders: xvd_playHeaders() });
    }
    return rows;
  } catch (e) {
    return [];
  }
}


function xvd_shortTitleOf(s) {
  return xvd_t(s).slice(0, 40);
}


function xvd_isVideoPath(u) {
  return /\/video[.\d]/i.test(String(u || ""));
}


function xvd_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return xvd_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return xvd_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return xvd_t(v.link);
    if (typeof v.url === "string" && v.url) return xvd_t(v.url);
    if (typeof v.id === "string" && v.id) return xvd_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// 厂牌词元：AVDB 传 "Blacked.2026.11.14 …" 这类标题时，开头厂牌 + 日期
// 不是内容词；matchFull（relTokensOf）会把它算进匹配，覆盖率被压到
// 2/3 < 80%，全部候选被拒。去厂牌后保留全量词元口径（Pornhub stream
// buildCtx 同款）。

function xvd_studioOf(text) {
  var m = String(text || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  return m ? m[1].toLowerCase() : "";
}


async function xvd_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 XVideos 视频页地址/集对象：直接解析
    var direct = xvd_unwrapLink(params.item || params);
    if (!direct) direct = xvd_unwrapLink(params);
    if (direct) {
      // 直链（.m3u8/.mp4）直接回传；m3u8 主清单展开变体
      if (/\.m3u8(\?|$)/i.test(direct)) {
        var vars0 = await xvd_pickAllQualities(direct);
        if (vars0.length > 1) {
          var rows0 = [];
          for (var v0 = 0; v0 < vars0.length && rows0.length < 8; v0++) {
            rows0.push({ name: "XVideos · " + vars0[v0].name, url: vars0[v0].url, playerType: "system", customHeaders: xvd_playHeaders() });
          }
          return rows0;
        }
        return [{ name: "XVideos · 自适应", url: direct, playerType: "system", customHeaders: xvd_playHeaders() }];
      }
      if (/\.mp4(\?|$)/i.test(direct)) {
        return [{ name: "XVideos · MP4", url: direct, playerType: "system", customHeaders: xvd_playHeaders() }];
      }
      if (xvd_isVideoPath(direct)) {
        return await xvd_resolveVideo(xvd_absUrl(direct), "");
      }
    }
    // (b) 详情上下文：欧美片无番号，只按标题词元搜
    var text = xvd_t(params.title) + " " + xvd_t(params.seriesName) + " " + xvd_t(params.description);
    var tokens = xvd_nameTokensOf(text).slice(0, 4);
    // 1.0.1：匹配用内容词（只从标题取，去 studio/停用词/年份），搜索词不动。
    var matchToks = xvd_contentTokensOf(xvd_t(params.title) + " " + xvd_t(params.seriesName), xvd_t(params.title) || xvd_t(params.seriesName));
    // 1.0.3：命中判定另用标题侧全量词元（含 2 字符/集数），避免泛词标题被判不中
    var matchFull = xvd_relTokensOf(xvd_t(params.title) + " " + xvd_t(params.seriesName));
    var _st = xvd_studioOf(xvd_t(params.title) || xvd_t(params.seriesName));
    if (_st) matchFull = matchFull.filter(function (w) { return w !== _st; });
    var actorToks = xvd_actorTokensFromDesc(xvd_t(params.description), matchToks);
    if (matchToks.length < 1) return [];
    // 1.0.5：搜索词也用去厂牌/日期的内容词（matchToks），不用含厂牌/
    // 日期 的 tokens——"blacked 2026 best morning" 搜不到，内容词才搜得到。
    var query = matchToks.slice(0, 4).join(" ")
    var list = await xvd_searchXvideos(query);
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      if (xvd_itemRelevant(list[i].title, matchFull, actorToks)) kept.push(list[i]);
      if (kept.length >= 2) break;
    }
    var rows = [];
    for (var j = 0; j < kept.length && rows.length < 8; j++) {
      var r = await xvd_resolveVideo(kept[j].link, xvd_shortTitleOf(kept[j].title));
      for (var q = 0; q < r.length; q++) rows.push(r[q]);
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var epo_HOST = "https://www.eporner.com";

var epo_API_SEARCH = epo_HOST + "/api/v2/video/search/";

var epo_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";


function epo_t(v) { return String(v == null ? "" : v).trim(); }


function epo_decodeHtml(s) {
  var r = epo_t(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
  r = r.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); });
  r = r.replace(/&#x([0-9a-fA-F]+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
  return r;
}


function epo_pageHeaders() {
  return {
    "User-Agent": epo_UA,
    "Referer": epo_HOST + "/",
    "Cookie": "age_verified=1",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9"
  };
}

function epo_apiHeaders() {
  return { "User-Agent": epo_UA, "Referer": epo_HOST + "/", "Accept": "application/json" };
}

function epo_playHeaders() {
  return { "User-Agent": epo_UA, "Referer": epo_HOST + "/", "Cookie": "age_verified=1" };
}

// GET：返回 { body, status }。status 缺失按 200 处理（部分宿主不回 status），
// 但正文为空一律当失败。

async function epo_httpGet(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || epo_pageHeaders() });
    var raw = res && res.data;
    var body = raw == null ? "" : (typeof raw === "string" ? raw : JSON.stringify(raw));
    var st = res && res.status != null ? parseInt(res.status, 10) : 200;
    if (isNaN(st)) st = 200;
    return { body: body || "", status: st };
  } catch (e) {
    return { body: "", status: 0 };
  }
}


function epo_jsonOf(text) {
  var s = epo_t(text);
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) {}
  // 有些网关会在 JSON 前后塞空白/BOM
  var i = s.indexOf("{"), j = s.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return JSON.parse(s.slice(i, j + 1)); } catch (e2) {} }
  return null;
}

// ---------------- 词元与番号 ----------------


var epo_STOP_TOKENS = {
  "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1,
  "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "vol": 1, "episode": 1,
  "ep": 1, "part": 1, "pt": 1
};
// 泛词：在任何一部片标题里都可能出现，单独命中不代表是同一部片。
// 双向覆盖率校验之外还要「至少一个非泛词命中」，这一层防的是短标题撞车。

var epo_GENERIC_TOKENS = {
  // 只留真正没有区分度的词（虚词、极泛的动作/身体词）。
  // dripping / drippings / cutie / wet / needs / bbc 这类看似泛、实则
  // 在片名里承担辨识作用的词不在此列——它们被当成泛词后，
  // "Dripping Wet Cutie Needs BBC" 会因 strong=0 被判不匹配（实测踩过）。
  "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1,
  "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "my": 1, "me": 1,
  "you": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "has": 1, "had": 1, "all": 1, "very": 1, "more": 1,
  "most": 1, "just": 1, "when": 1, "who": 1, "how": 1, "why": 1, "does": 1,
  "did": 1, "get": 1, "got": 1, "like": 1, "take": 1, "takes": 1, "give": 1,
  "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1, "do": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "big": 1,
  "uncensored": 1, "censored": 1, "amateur": 1
};


function epo_norm(s) { return epo_t(s).toLowerCase().replace(/[^a-z0-9]+/g, ""); }


function epo_tokensOf(s) {
  var out = [], m, re = /[a-z0-9]+/gi, str = epo_t(s);
  while ((m = re.exec(str)) !== null) out.push(m[0].toLowerCase());
  return out;
}

// 词元近似相等：完全相同 / 互为前缀且都 ≥4 字符 / 单复数 s 差异

function epo_tokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}

// 标题 → 有效内容词（去停用词、纯数字、厂牌名）

function epo_contentTokensOf(text, dropStudio) {
  var toks = epo_tokensOf(text), out = [], seen = {};
  var drop = dropStudio ? epo_norm(dropStudio) : "";
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (epo_STOP_TOKENS[w]) continue;
    if (/^\d+$/.test(w)) continue;
    if (drop && epo_norm(w) === drop) continue;
    if (seen[w]) continue;
    seen[w] = 1;
    out.push(w);
  }
  return out;
}

// 词形变体：Eporner 搜索是精确词匹配，dripping 查不到 drippings。
// 对每个 ≥4 字符的词，额外生成去掉尾 s / 补尾 s 的写法，查询时逐个试。

function epo_tokenVariants(w) {
  var out = [w];
  if (w.length >= 4) {
    if (/s$/.test(w)) out.push(w.slice(0, -1));
    else out.push(w + "s");
  }
  return out;
}

// 一组词元 → 若干查询串：原始 + 每个词换成变体（只换一个，避免组合爆炸）

function epo_queryVariants(tokens, maxOut) {
  var base = tokens.join(" ");
  var out = [base];
  for (var i = 0; i < tokens.length && out.length < (maxOut || 4); i++) {
    var vs = epo_tokenVariants(tokens[i]);
    for (var j = 1; j < vs.length; j++) {
      var copy = tokens.slice(0);
      copy[i] = vs[j];
      var q = copy.join(" ");
      if (out.indexOf(q) < 0) out.push(q);
      if (out.length >= (maxOut || 4)) break;
    }
  }
  return out;
}

// 从标题系字段抽番号：形如 ABC-123 / FC2-PPV-5009459 / HEYZO-4013 / 123AB-4567

function epo_extractCode(text) {
  var s = epo_t(text);
  if (!s) return "";
  var m = s.match(/\b(FC2[-_ ]?PPV[-_ ]?\d{5,8})\b/i);
  if (m) return m[1].toUpperCase().replace(/[_\s]+/g, "-").replace(/-+/g, "-");
  m = s.match(/\b([A-Za-z][A-Za-z0-9]{1,9})[-_ ](\d{2,7})\b/);
  if (m) {
    var pre = m[1].toUpperCase();
    if (/^(19|20)\d{2}$/.test(pre)) return "";       // 年份不是厂牌
    if (/^(FULL|HD|PART|EP|VOL|DAY|NO)$/.test(pre)) return "";
    if (/^\d+$/.test(pre)) return "";
    return pre + "-" + m[2];
  }
  return "";
}

// 标题侧厂牌（studio）：形如 DigitalPlayground.26.11.19 / Blacked.2026.11.14

function epo_studioOf(title) {
  var m = epo_t(title).match(/^\s*([A-Za-z][A-Za-z0-9]{3,})[.\s]/);
  return m ? m[1] : "";
}

// ---------------- 候选校验（唯一出口：返回 true 才允许出数） ----------------

// 番号路：候选标题归一串后必须包含番号串

function epo_codeMatched(code, candTitle) {
  var c = epo_norm(code);
  if (!c || c.length < 5) return false;
  return epo_norm(candTitle).indexOf(c) >= 0;
}

// 标题路（2.0.0 校准，2026-11-23 实测）：
//   只看「标题侧覆盖率 covA」——候选标题常带女优名/厂牌前缀，比原标题长得多，
//   拿候选侧覆盖率 covB 当主判据会把真命中全否掉（实测目标候选 covB 仅 0.71）。
//   covA ≥ 0.8 且至少 2 个 ≥5 字符的长词命中 → 认。
//   短标题（≤3 个内容词）没有冗余，要求 covA = 1.0 且 covB ≥ 0.4，
//   否则 "Me and My Best Friend" 这类两三个泛词就能撞上整片库。
//   实测校准样本：
//     · 正：Blacked.2026.11.14 Dripping Wet Cutie Needs BBC
//           → "Blacked Vixi Rafi Drippings Wet Cutie Needs BBC" covA=1.00 long=4 → 认
//     · 负：blacked.17.08.13 Me and My Best Friend      → 无候选过线
//     · 负：DigitalPlayground.26.11.19 Crash And Burn!  → 无候选过线

function epo_titleMatched(origTitle, candTitle) {
  var a = epo_contentTokensOf(origTitle);
  var b = epo_contentTokensOf(candTitle);
  if (a.length < 2 || b.length < 2) return false;
  var hits = [], strong = 0;
  for (var i = 0; i < a.length; i++) {
    var ok = false;
    for (var j = 0; j < b.length; j++) if (epo_tokEq(a[i], b[j])) { ok = true; break; }
    if (ok) {
      hits.push(a[i]);
      if (!epo_GENERIC_TOKENS[a[i]]) strong++;
    }
  }
  var covA = hits.length / a.length;
  var longHits = 0;
  for (var k = 0; k < hits.length; k++) if (hits[k].length >= 5) longHits++;
  if (a.length <= 3) {
    // 短标题：泛词太多，必须同时有非泛词命中
    if (!strong) return false;
    var hitB = 0;
    for (var l = 0; l < b.length; l++) {
      var ok2 = false;
      for (var m = 0; m < a.length; m++) if (epo_tokEq(b[l], a[m])) { ok2 = true; break; }
      if (ok2) hitB++;
    }
    var covB = hitB / b.length;
    return covA >= 1.0 && longHits >= 1 && covB >= 0.4;
  }
  return covA >= 0.8 && longHits >= 2;
}

// ---------------- 取数 ----------------

// 官方搜索接口：AND 全词匹配，无命中回空数组（不会像 404 页那样塞推荐）

async function epo_apiSearch(query, perPage) {
  var u = epo_API_SEARCH + "?query=" + encodeURIComponent(epo_t(query)) +
    "&per_page=" + (perPage || 30) + "&format=json&thumbsize=medium";
  var r = await epo_httpGet(u, epo_apiHeaders());
  if (r.status !== 200 || !r.body) return [];
  var d = epo_jsonOf(r.body);
  if (!d || !d.videos || !d.videos.length) return [];
  var out = [];
  for (var i = 0; i < d.videos.length; i++) {
    var v = d.videos[i];
    if (!v || !v.id) continue;
    out.push({
      id: epo_t(v.id),
      title: epo_decodeHtml(epo_t(v.title)),
      url: epo_t(v.url) || (epo_HOST + "/video-" + epo_t(v.id) + "/"),
      length: epo_t(v.length_min)
    });
  }
  return out;
}

// 候选视频页 → /dload/ mp4 各档（≤720p，同档优先 H.264）

async function epo_downloadsOf(videoUrl) {
  var r = await epo_httpGet(videoUrl, epo_pageHeaders());
  if (r.status !== 200 || !r.body) return [];
  var raw = r.body;
  var re = /\/dload\/[^"'\s\\]+\.mp4/gi, m, seen = {}, list = [];
  while ((m = re.exec(raw)) !== null) {
    var dl = m[0];
    if (seen[dl]) continue;
    seen[dl] = 1;
    var qm = dl.match(/\/(\d+)\/[^\/]*?-(\d+)p(-av1)?\.mp4$/i);
    var q = qm ? parseInt(qm[2], 10) : 0;
    if (q > 720) continue;
    list.push({ q: q || 0, av1: qm && qm[3] ? 1 : 0, url: epo_HOST + dl });
  }
  list.sort(function (x, y) {
    if (y.q !== x.q) return y.q - x.q;
    return x.av1 - y.av1;
  });
  var out = [], seenQ = {};
  for (var i = 0; i < list.length; i++) {
    var key = String(list[i].q);
    if (seenQ[key]) continue;
    seenQ[key] = 1;
    out.push(list[i]);
  }
  return out;
}


function epo_shortTitleOf(s) {
  var x = epo_t(s).replace(/\s+/g, " ");
  if (x.length <= 44) return x;
  return x.slice(0, 44).replace(/[\s,.\-]+$/, "") + "…";
}

// 命中候选 → 可播行

async function epo_rowsFor(hit) {
  var quals = await epo_downloadsOf(hit.url);
  var rows = [];
  for (var i = 0; i < quals.length && rows.length < 4; i++) {
    var qn = quals[i].q > 0 ? (quals[i].q + "p") : "正片";
    rows.push({
      name: "Eporner · " + qn + (hit.length ? (" · " + hit.length) : "") + (hit.title ? (" · " + epo_shortTitleOf(hit.title)) : ""),
      url: quals[i].url,
      playerType: "system",
      customHeaders: epo_playHeaders()
    });
  }
  return rows;
}


function epo_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return epo_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return epo_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return epo_t(v.link);
    if (typeof v.url === "string" && v.url) return epo_t(v.url);
    if (typeof v.id === "string" && v.id) return epo_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// ---------------- 入口 ----------------


async function epo_loadResource(params) {
  try {
    params = params || {};

    // (a) 已经是可播直链：原样透传
    var direct = epo_unwrapLink(params.item || params);
    if (!direct) direct = epo_unwrapLink(params);
    if (direct && /^https?:\/\//i.test(direct) && /\.mp4(\?|$)/i.test(direct)) {
      return [{ name: "Eporner · 播放", url: direct, playerType: "system", customHeaders: epo_playHeaders() }];
    }
    // (b) 已经是 Eporner 视频页：解析出档位
    if (direct && /eporner\.com\/video-/i.test(direct)) {
      var vpage = direct.split("#")[0].split("?")[0];
      var qualsD = await epo_downloadsOf(vpage);
      var rowsD = [];
      for (var d0 = 0; d0 < qualsD.length && rowsD.length < 4; d0++) {
        rowsD.push({
          name: "Eporner · " + (qualsD[d0].q > 0 ? (qualsD[d0].q + "p") : "正片"),
          url: qualsD[d0].url,
          playerType: "system",
          customHeaders: epo_playHeaders()
        });
      }
      if (rowsD.length) return rowsD;
    }

    // (c) 详情上下文
    var titleText = epo_t(params.title) || epo_t(params.seriesName);
    var descText = epo_t(params.description);
    var allText = [params.title, params.seriesName, params.description].map(epo_t).join(" ");
    var code = epo_extractCode(titleText) || epo_extractCode(allText);
    var studio = epo_studioOf(titleText);

    var queries = [];
    var guard = null;   // 校验函数
    if (code) {
      // 番号路：强身份校验
      guard = function (cand) { return epo_codeMatched(code, cand.title); };
      queries.push(code);
      queries.push(code.replace(/-/g, " "));
      var digits = code.replace(/^[A-Za-z0-9]*?[-_ ]/, "");
      if (digits && digits.length >= 5) queries.push(code.replace(/[-_ ]/g, ""));
    } else {
      // 标题路：长→短逐级放宽
      var toks = epo_contentTokensOf(titleText + " " + descText, studio);
      var uniq = [], seenT = {};
      for (var i = 0; i < toks.length; i++) {
        if (seenT[toks[i]]) continue;
        seenT[toks[i]] = 1;
        uniq.push(toks[i]);
      }
      if (uniq.length < 2) return [];
      guard = function (cand) { return epo_titleMatched(titleText, cand.title); };
      // 先试长查询（区分度最高），再逐级放宽；每级都带词形变体
      var lens = [6, 5, 4, 3, 2];
      for (var li = 0; li < lens.length; li++) {
        var n = lens[li];
        if (n > uniq.length) continue;
        var qs = epo_queryVariants(uniq.slice(0, n), 3);
        for (var qj = 0; qj < qs.length; qj++) queries.push(qs[qj]);
      }
      // 兜底：去掉厂牌后的核心长词组合（有些标题厂牌与片名连写）
      var longs = [];
      for (var lj = 0; lj < uniq.length; lj++) if (uniq[lj].length >= 5) longs.push(uniq[lj]);
      if (longs.length >= 2) {
        var qs2 = epo_queryVariants(longs.slice(0, 3), 2);
        for (var qk = 0; qk < qs2.length; qk++) queries.push(qs2[qk]);
      }
    }

    var triedQuery = {};
    for (var qi = 0; qi < queries.length; qi++) {
      var q = epo_t(queries[qi]);
      if (!q || triedQuery[q]) continue;
      triedQuery[q] = 1;
      var cands = await epo_apiSearch(q, 30);
      if (!cands.length) continue;
      for (var ci = 0; ci < cands.length && ci < 24; ci++) {
        if (!guard(cands[ci])) continue;
        var rows = await epo_rowsFor(cands[ci]);
        if (rows.length) return rows;
        // 命中但该片页面上没抽到 mp4：换下一个候选，别停在死路上
      }
    }
    return [];
  } catch (e) {
    return [];
  }
}

var xnx_HOSTS = [
  "https://xnxx.health",
  "https://www.xnxx.health",
  "https://xnxx.com",
  "https://www.xnxx.com"
];

var xnx_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

var xnx_activeHost = null;


function xnx_t(v) {
  return String(v == null ? "" : v).trim();
}


function xnx_pageHeaders() {
  return {
    "User-Agent": xnx_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9"
  };
}


function xnx_playHeaders() {
  return {
    "User-Agent": xnx_UA,
    "Referer": (xnx_activeHost || xnx_HOSTS[0]) + "/"
  };
}

// 番号抽取（与字幕聚合 lai_subtitleagg 的 subExtractCode 同芯）
// 1.0.2 修（2026-11-23，真机错配坐实）：
//  ① 英文单词不再被当番号——1.0.1 的 /[A-Z]{2,10}[- ]\d{2,8}/ 会把
//     "Uncensored · Japanese" + aid "659591" 拼成 "JAPANESE-659591"，
//     详情上下文里的 id/link 数字一进抽取文本就造出鬼番号，之后按番号
//     精确匹配必然落空，只剩宽松标题命中 → 全站错配（KIN8-3723 出
//     "Redhead massage therapist"）。
//  ② studio 日期形（Blacked.2026.11.14 / DigitalPlayground.26.11.19）
//     先按 Studio.YYYY.MM.DD 整段抹掉，不再产出 "BLACKED-2026"。
//  ③ 无竖杠形态的连写号（HEYZO1234 / 1PONDO123456）仍认，但要求 ≥3 位数字
//     且不是年份/日期残段。

function xnx_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  // studio 日期形整段抹掉（Blacked.2026.11.14 → ""）
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    // 英文单词 + 年份/日期残段不是番号（BLACKED-2026 一类）
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    // 前缀必须是「看起来像厂牌缩写的」：含数字或 ≤6 字母的短码；"UNCENSORED"、
    // "JAPANESE"、"AMATEUR" 这类完整英文单词一律不认。
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}


function xnx_looseOf(s) {
  return String(s || "").replace(/[-_\s.]/g, "").toLowerCase();
}

// 标题有效词元：拉丁/数字词 >=3 字符、汉字串 >=2 字（字幕聚合 titleTokensOf 同口径）

function xnx_titleTokensOf(title) {
  var t2 = String(title || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var re2 = /[一-鿿]+/g;
  while ((m = re2.exec(t2)) !== null) if (m[0].length >= 2) toks.push(m[0]);
  return toks;
}

// 详情上下文：与字幕聚合 buildCtx 同口径取字段

function xnx_buildCtx(params) {
  params = params || {};
  var rawFields = [params.title, params.seriesName, params.description].map(xnx_t).filter(Boolean);
  // 1.0.2：id/link/url 不参与番号抽取——avdb 数字 id 与 javdb 短 id 拼进
  // 上下文会造出鬼番号（见 subExtractCode 注释），番号只从标题系字段取。
  var rawText = rawFields.join(" ");
  var titleText = xnx_t(params.title) || xnx_t(params.seriesName);
  var code = xnx_subExtractCode(rawText) || xnx_subExtractCode(titleText);
  var tokens = xnx_titleTokensOf(titleText + " " + xnx_t(params.description));
  if (code) {
    var codeToks = code.toLowerCase().split("-");
    tokens = tokens.filter(function (w) { return codeToks.indexOf(w) < 0 && w !== xnx_looseOf(code); });
  }
  var seen = {};
  tokens = tokens.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
  // 1.0.5：搜索词也去厂牌词元（"blacked 2026 crash burn" 搜不到）。
  var _stx = titleText.match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (_stx) {
    var _sx = _stx[1].toLowerCase();
    tokens = tokens.filter(function (w) { return w !== _sx; });
  }
  // 1.0.3：命中判定用「标题侧」词元（描述里的杂词会把覆盖率稀释掉，
  // 真片反被判不相关）；搜索词仍用上面那套 tokens。
  var matchTokens = xnx_relTokensOf(titleText);
  // 1.0.5：去厂牌词元（AVDB 传 "Blacked.2026.11.14 …" 时 "blacked"
  // 进匹配，覆盖率 2/3 < 80% 拒掉全部候选；Pornhub stream 同款）。
  var _stm = titleText.match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (_stm) {
    var _st = _stm[1].toLowerCase();
    matchTokens = matchTokens.filter(function (w) { return w !== _st; });
  }
  if (code) {
    var ctoks = String(code).toLowerCase().split("-");
    matchTokens = matchTokens.filter(function (w) { return ctoks.indexOf(w) < 0 && w !== xnx_looseOf(code); });
  }

  return { code: code, compact: code ? code.replace(/[-_]/g, "") : "", displayText: titleText, tokens: tokens, matchTokens: matchTokens, rawText: rawText };
}

// ===== 1.0.3 统一相关性口径（全模块同一份，改这里就等于全改）=====
// 1.0.2 的「泛词只凑数」有两处硬伤：① 泛词表收得太宽（dripping/wet/cutie/
// bbc 都在里面），整条标题全是泛词时强词数为 0，同一部片反被判不匹配；
// ② 只要命中 3 个词元就过，同厂牌异片（"Me and My Best Friend" 撞
// "Best Friend Older Cock Temptation"）照样串台。1.0.3 改成「标题侧词元
// 覆盖率」判定，并保留归一后完全一致 / 长短语两条直通分支。

var xnx_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };

// 泛词：只留没有辨识度的虚词与极泛词。dripping/wet/cutie/bbc/ultimate/
// seductress 这类承担片名辨识作用的词一律算强词。

var xnx_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };

// 日期形（Studio.YYYY.MM.DD / 17.08.13 / 2026）不是内容词，先剥掉再切词，
// 免得候选标题省掉日期时覆盖率被拉低；但「Episode 3」这种集数要保留。

function xnx_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function xnx_relTokensOf(text) {
  var s = xnx_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || xnx_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function xnx_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

// 词元近似相等：相同 / 互为前缀且都 ≥4 字符 / 单复数差异

function xnx_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}

// 唯一相关性出口。tokens 应传「标题侧」词元（ctx.matchTokens），
// hay 为候选标题（可带 slug/番号）。
//   ① 归一后完全一致 → 命中（同一部片只差标点/大小写/全半角）
//   ② 标题侧词元覆盖 100% → 命中（候选多了女优名/厂牌前缀也认；
//      纯泛词标题须 ≥3 词元，否则「Best Friend」两个字就能撞整片库）
//   ③ 覆盖 ≥80% 且 ≥2 个强词命中 → 命中（站点换了少量词的同一部片）
//   ④ 其余一律否——不设「连续短语命中即过」的捷径：候选多一个集数/年份
//      数字时，短语照样能中，"Crash And Burn Episode 2" 会撞 Episode 3。

function xnx_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = xnx_relNorm(tl);
  if (hayNorm && hayNorm === xnx_relNorm(a.join(" "))) return true;
  var b = xnx_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (xnx_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!xnx_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  // 1.0.4：短标题（≤5 词元）光靠泛词凑满覆盖率仍会串台——实测
  // "Me and My Best Friend" 命中 XVideos 的 "... My best friend ..."（强词只有
  // blacked→black 前缀一项）。既然词元少，就要求至少 2 个强词才算同一部片。
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function xnx_itemRelevant(title, ctx) {
  if (ctx.code) {
    var tll = String(title || "").toLowerCase();
    if (tll.indexOf(String(ctx.code).toLowerCase()) >= 0) return true;
    if (xnx_looseOf(title).indexOf(xnx_looseOf(ctx.code)) >= 0) return true;
    return false;
  }
  return xnx_relMatch(title, ctx.matchTokens || ctx.tokens, ctx.actorToks);
}

// 依次试各镜像，首个回长页面者胜出并记住（原模块 getText 同款）

async function xnx_getText(path) {
  var hosts = xnx_activeHost ? [xnx_activeHost].concat(xnx_HOSTS.filter(function (h) { return h !== xnx_activeHost; })) : xnx_HOSTS;
  for (var i = 0; i < hosts.length; i++) {
    try {
      var res = await Widget.http.get(hosts[i] + path, { headers: xnx_pageHeaders() });
      var body = res && res.data != null ? String(res.data) : "";
      if (body.length > 1000) { xnx_activeHost = hosts[i]; return body; }
    } catch (e) { /* 换下一个镜像 */ }
  }
  return "";
}

// 拉绝对地址（HLS 主清单在 CDN 域名上，不走镜像轮换）

async function xnx_getUrl(url) {
  try {
    var res = await Widget.http.get(url, { headers: xnx_pageHeaders() });
    return res && res.data != null ? String(res.data) : "";
  } catch (e) { return ""; }
}


function xnx_absUrl(u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  var h = xnx_activeHost || xnx_HOSTS[0];
  if (u.indexOf("//") === 0) return "https:" + u;
  return h + (u.charAt(0) === "/" ? u : "/" + u);
}


function xnx_parseList(html) {
  var videos = [];
  if (!html) return videos;
  var starts = [];
  var startRe = /<div[^>]*class="[^"]*thumb-block[^"]*"[^>]*>/g;
  var sm;
  while ((sm = startRe.exec(html)) !== null) starts.push(sm.index);
  var blocks = [];
  for (var s = 0; s < starts.length; s++) {
    var end = (s + 1 < starts.length) ? starts[s + 1] : starts[s] + 4000;
    if (end - starts[s] > 4000) end = starts[s] + 4000;
    blocks.push(html.slice(starts[s], end));
  }
  var seen = {};
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    var am = b.match(/<a[^>]*href="(\/video-[^"]+|\/search-video[^"]*)"/i);
    if (!am) continue;
    var href = am[1];
    if (seen[href]) continue;
    seen[href] = true;
    var tm = b.match(/title="([^"]{2,200})"/i);
    var name = tm ? tm[1].trim() : href.split("/").pop().replace(/-/g, " ");
    var link = xnx_absUrl(href);
    videos.push({ title: name.slice(0, 120), link: link });
    if (videos.length >= 60) break;
  }
  return videos;
}


async function xnx_searchXnxx(wd) {
  try {
    var html = await xnx_getText("/search/" + encodeURIComponent(wd));
    return xnx_parseList(html);
  } catch (e) {
    return [];
  }
}

// 详情页 HLS 主清单地址（setVideoHLS）

function xnx_extractHlsMaster(html) {
  var m = html.match(/setVideoHLS\(['"]([^'"]+)['"]\)/i);
  return m ? m[1].replace(/\\\//g, "/") : "";
}


function xnx_resolveAgainst(base, uri) {
  uri = String(uri || "").trim();
  if (!uri) return "";
  if (/^https?:\/\//i.test(uri)) return uri;
  if (uri.indexOf("//") === 0) return "https:" + uri;
  var b = String(base || "");
  var cut = b.lastIndexOf("/");
  return (cut > 8 ? b.slice(0, cut + 1) : b + "/") + uri;
}

// 从主清单取全部变体（原模块 pickAllHlsVariants 同款）

function xnx_pickAllHlsVariants(text, masterUrl) {
  if (!text || text.indexOf("#EXT-X-STREAM-INF") < 0) return [];
  var lines = String(text).split("\n");
  var vars = [];
  var seen = {};
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
    var rm = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    var bm = line.match(/BANDWIDTH=(\d+)/i);
    var uri = "";
    for (var j = i + 1; j < lines.length; j++) {
      var tt = lines[j].trim();
      if (tt) { uri = tt; break; }
    }
    if (!uri) continue;
    var url = xnx_resolveAgainst(masterUrl, uri);
    if (!url || seen[url]) continue;
    seen[url] = 1;
    var h = rm ? parseInt(rm[2], 10) : 0;
    var bw = bm ? parseInt(bm[1], 10) : 0;
    vars.push({
      h: h,
      bw: bw,
      url: url,
      name: h > 0 ? (h + "p") : (bw > 0 ? (Math.round(bw / 1000) + "kbps") : "自适应")
    });
  }
  vars.sort(function (a, b) { return (b.h - a.h) || (b.bw - a.bw); });
  return vars;
}

// mp4 兜底（原模块 mp4Fallback 同款；High=360p、Low=240p）

function xnx_mp4Fallback(html) {
  var defs = [
    { re: /setVideoUrlHigh\(['"]([^'"]+)['"]\)/, name: "360p" },
    { re: /setVideoUrlLow\(['"]([^'"]+)['"]\)/, name: "240p" },
    { re: /setVideoUrl\(['"]([^'"]+)['"]\)/, name: "MP4" },
    { re: /"url"\s*:\s*"([^"]+\.mp4[^"]*)"/, name: "MP4" },
    { re: /"url"\s*:\s*"([^"]+\.m3u8[^"]*)"/, name: "自适应" }
  ];
  for (var i = 0; i < defs.length; i++) {
    var m = html.match(defs[i].re);
    if (m) return { url: m[1].replace(/\\\//g, "/"), name: defs[i].name };
  }
  var m2 = html.match(/https?:\/\/[^\s"'<>]+\.mp4[^\s"'<>]*/);
  return m2 ? { url: m2[0], name: "MP4" } : { url: "", name: "" };
}

// 解析一部 XNXX 视频为可播行（最多 3 档，高→低）

async function xnx_resolveVideo(link, shortTitle) {
  try {
    var path = String(link || "").replace(/^https?:\/\/[^/]+/i, "");
    if (path.charAt(0) !== "/") path = "/" + path;
    var html = await xnx_getText(path);
    if (!html) return [];
    var variants = [];
    var hlsMaster = xnx_extractHlsMaster(html);
    if (hlsMaster) {
      var mtext = await xnx_getUrl(hlsMaster);
      variants = xnx_pickAllHlsVariants(mtext, hlsMaster);
      if (!variants.length) variants.push({ name: "自适应", url: hlsMaster });
    }
    if (!variants.length) {
      var fb = xnx_mp4Fallback(html);
      if (fb.url) variants.push({ name: fb.name, url: fb.url });
    }
    variants = variants.slice(0, 3);
    var rows = [];
    for (var vi = 0; vi < variants.length; vi++) {
      rows.push({ name: "XNXX · " + variants[vi].name + (shortTitle ? " · " + shortTitle : ""), url: variants[vi].url, playerType: "system", customHeaders: xnx_playHeaders() });
    }
    return rows;
  } catch (e) {
    return [];
  }
}


function xnx_shortTitleOf(s) {
  return xnx_t(s).slice(0, 40);
}

// App 可能把集/卡片对象直接传给 loadResource，递归抠链接

function xnx_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return xnx_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return xnx_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return xnx_t(v.link);
    if (typeof v.url === "string" && v.url) return xnx_t(v.url);
    if (typeof v.id === "string" && v.id) return xnx_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}


async function xnx_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 XNXX 视频页地址/集对象：直接解析
    var direct = xnx_unwrapLink(params.item || params);
    if (!direct) direct = xnx_unwrapLink(params);
    if (direct && /xnxx\.(health|com)\/video-/i.test(direct)) {
      return await xnx_resolveVideo(direct, "");
    }
    // (b) 详情上下文：按番号/标题搜
    var ctx = xnx_buildCtx(params);
    var keys = [];
    if (ctx.code) { keys.push(ctx.code); keys.push(ctx.compact); }
    if (ctx.tokens.length >= 2) keys.push(ctx.tokens.slice(0, 4).join(" "));
    else if (ctx.tokens.length === 1 && !ctx.code) keys.push(ctx.tokens[0]);
    if (!keys.length) return [];
    var rows = [];
    var triedLinks = {};
    for (var k = 0; k < keys.length && rows.length < 9; k++) {
      var list = await xnx_searchXnxx(keys[k]);
      var kept = [];
      for (var i = 0; i < list.length; i++) {
        if (xnx_itemRelevant(list[i].title, ctx)) kept.push(list[i]);
        if (kept.length >= 3) break;
      }
      for (var j = 0; j < kept.length && rows.length < 9; j++) {
        if (triedLinks[kept[j].link]) continue;
        triedLinks[kept[j].link] = 1;
        var r = await xnx_resolveVideo(kept[j].link, xnx_shortTitleOf(kept[j].title));
        for (var q = 0; q < r.length; q++) rows.push(r[q]);
      }
      if (rows.length) break;
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var pbn_SITE = "https://pimpbunny.net";

var pbn_COM = "https://pimpbunny.com";

var pbn_STREAM_WORKER = "https://pimpbunny-stream.li768435813.workers.dev";

var pbn_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";


function pbn_t(v) {
  return String(v == null ? "" : v).trim();
}


function pbn_decodeHtml(s) {
  var r = pbn_t(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  r = r.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); });
  r = r.replace(/&#x([0-9a-fA-F]+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
  return r;
}

// 纯 JS base64 解码（URL-safe 兼容），返回 UTF-8 字符串（原模块 b64decode 同款）

function pbn_b64decode(s) {
  try {
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
    while (s.length % 4) s += "=";
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var rev = {};
    for (var i = 0; i < chars.length; i++) rev[chars.charAt(i)] = i;
    var bytes = [];
    for (var j = 0; j < s.length; j += 4) {
      var a = rev[s.charAt(j)] || 0;
      var b = rev[s.charAt(j + 1)] || 0;
      var c = s.charAt(j + 2) === "=" ? 0 : (rev[s.charAt(j + 2)] || 0);
      var d = s.charAt(j + 3) === "=" ? 0 : (rev[s.charAt(j + 3)] || 0);
      bytes.push((a << 2) | (b >> 4));
      if (s.charAt(j + 2) !== "=") bytes.push(((b & 15) << 4) | (c >> 2));
      if (s.charAt(j + 3) !== "=") bytes.push(((c & 3) << 6) | d);
    }
    var out = "";
    for (var k = 0; k < bytes.length; k++) {
      var by = bytes[k];
      if (by < 128) { out += String.fromCharCode(by); continue; }
      var extra = (by >= 224 ? 2 : (by >= 192 ? 1 : 0));
      var code = by & (extra === 2 ? 15 : 31);
      for (var e2 = 1; e2 <= extra && k + e2 < bytes.length; e2++) {
        code = (code << 6) | (bytes[k + e2] & 63);
      }
      k += extra;
      out += String.fromCharCode(code);
    }
    return out;
  } catch (e) { return ""; }
}


function pbn_fixUrl(u) {
  u = pbn_t(u);
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return pbn_SITE + u;
  return pbn_SITE + "/" + u;
}


function pbn_isShield(html) {
  if (!html || typeof html !== "string") return true;
  if (html.length < 2000) return true;
  if (/Establishing a secure connection/i.test(html.slice(0, 3000))) return true;
  return false;
}

// 直连失败走 jina 兜底（原模块 getText 同款）

async function pbn_getText(url, referer) {
  try {
    var res = await Widget.http.get(url, {
      headers: {
        "User-Agent": pbn_UA,
        "Referer": referer || pbn_SITE + "/",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    if (body && !pbn_isShield(body)) return body;
  } catch (e) { /* 直连失败，走 jina 兜底 */ }
  try {
    var jr = await Widget.http.get("https://r.jina.ai/" + url, {
      headers: {
        "User-Agent": pbn_UA,
        "x-respond-with": "html",
        "Accept": "text/html,*/*"
      }
    });
    var jb = jr && jr.data != null ? (typeof jr.data === "string" ? jr.data : JSON.stringify(jr.data)) : "";
    if (jb && !pbn_isShield(jb)) return jb;
  } catch (e) { /* jina 也失败 */ }
  return "";
}

// 标题拉丁词元（模特名）：拉丁/数字词 >=3 字符，去重

function pbn_nameTokensOf(text) {
  var t2 = String(text || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var seen = {};
  return toks.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
}

// 1.0.1 从严：内容词 = 标题词元去 studio/停用词/年份；studio 只进搜索词，不进匹配。

var pbn_TITLE_STOPWORDS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "vol": 1, "episode": 1, "ep": 1, "part": 1 };

function pbn_contentTokensOf(text, titleText) {
  var toks = pbn_nameTokensOf(text);
  var out = [], seen = {};
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (pbn_TITLE_STOPWORDS[w]) continue;
    if (/^\d+$/.test(w)) continue;
    if (seen[w]) continue; seen[w] = 1; out.push(w);
  }
  var m = String(titleText || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (m) {
    var studio = m[1].toLowerCase();
    out = out.filter(function (w) { return w !== studio; });
  }
  return out;
}
// 演员词元：描述里“、”连接的演员段中、出现在标题内容词里的词元（仅标题里有演员名时才作硬要求）。

function pbn_actorTokensFromDesc(desc, titleToks) {
  var out = [];
  var parts = String(desc || "").split(/ · /);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("、") < 0) continue;
    var toks = pbn_nameTokensOf(parts[i]);
    for (var j = 0; j < toks.length; j++) {
      if (titleToks.indexOf(toks[j]) >= 0 && out.indexOf(toks[j]) < 0) out.push(toks[j]);
    }
  }
  return out;
}

// ===== 1.0.3 统一相关性口径（全模块同一份，改这里就等于全改）=====
// 1.0.2 的「泛词只凑数」有两处硬伤：① 泛词表收得太宽（dripping/wet/cutie/
// bbc 都在里面），整条标题全是泛词时强词数为 0，同一部片反被判不匹配；
// ② 只要命中 3 个词元就过，同厂牌异片（"Me and My Best Friend" 撞
// "Best Friend Older Cock Temptation"）照样串台。1.0.3 改成「标题侧词元
// 覆盖率」判定，并保留归一后完全一致 / 长短语两条直通分支。

var pbn_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };

// 泛词：只留没有辨识度的虚词与极泛词。dripping/wet/cutie/bbc/ultimate/
// seductress 这类承担片名辨识作用的词一律算强词。

var pbn_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };

// 日期形（Studio.YYYY.MM.DD / 17.08.13 / 2026）不是内容词，先剥掉再切词，
// 免得候选标题省掉日期时覆盖率被拉低；但「Episode 3」这种集数要保留。

function pbn_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function pbn_relTokensOf(text) {
  var s = pbn_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || pbn_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function pbn_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

// 词元近似相等：相同 / 互为前缀且都 ≥4 字符 / 单复数差异

function pbn_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}

// 唯一相关性出口。tokens 应传「标题侧」词元（ctx.matchTokens），
// hay 为候选标题（可带 slug/番号）。
//   ① 归一后完全一致 → 命中（同一部片只差标点/大小写/全半角）
//   ② 标题侧词元覆盖 100% → 命中（候选多了女优名/厂牌前缀也认；
//      纯泛词标题须 ≥3 词元，否则「Best Friend」两个字就能撞整片库）
//   ③ 覆盖 ≥80% 且 ≥2 个强词命中 → 命中（站点换了少量词的同一部片）
//   ④ 其余一律否——不设「连续短语命中即过」的捷径：候选多一个集数/年份
//      数字时，短语照样能中，"Crash And Burn Episode 2" 会撞 Episode 3。

function pbn_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = pbn_relNorm(tl);
  if (hayNorm && hayNorm === pbn_relNorm(a.join(" "))) return true;
  var b = pbn_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (pbn_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!pbn_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  // 1.0.4：短标题（≤5 词元）光靠泛词凑满覆盖率仍会串台——实测
  // "Me and My Best Friend" 命中 XVideos 的 "... My best friend ..."（强词只有
  // blacked→black 前缀一项）。既然词元少，就要求至少 2 个强词才算同一部片。
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function pbn_itemRelevant(title, tokens, actorToks) {
  return pbn_relMatch(title, tokens, actorToks);
}


function pbn_parseList(html) {
  var list = [];
  if (!html) return list;
  var re = /<article[^>]*class="thumb-block[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var seg = m[1];
    var href = seg.match(/<a\s+href="([^"]+)"/);
    var title = seg.match(/<span\s+class="title">([^<]+)<\/span>/);
    if (!href || !title) continue;
    var id = pbn_fixUrl(href[1]);
    var name = pbn_decodeHtml(title[1]);
    if (!id || !name) continue;
    list.push({ title: name, link: id });
  }
  return list;
}

// 站方对 ?s= 里的 %20 会挂起（VM 实测 30s+ 无响应），空格必须编成 +
// （?s=angela+white 3 秒回），故 encode 后把 %20 换成 +

async function pbn_searchPb(query) {
  try {
    var html = await pbn_getText(pbn_SITE + "/?s=" + encodeURIComponent(query).replace(/%20/g, "+"));
    if (html && /search-video-number">\s*0\s+video/i.test(html)) return [];
    return pbn_parseList(html);
  } catch (e) {
    return [];
  }
}

// 从 /stream 地址解出 .com 视频页（原模块 comVideoFromStream 同款）

function pbn_comVideoFromStream(stream) {
  try {
    var m = String(stream || "").match(/\/stream\/(?:video\.mp4\?v=)?([A-Za-z0-9+/=_-]+)(?:\.mp4)?/i);
    if (!m) return "";
    var dec = pbn_b64decode(m[1]);
    if (/^https:\/\/pimpbunny\.com\/videos\/[^/]+\/$/.test(dec)) return dec;
  } catch (e) { /* 不是可解的 /stream 形态 */ }
  return "";
}


function pbn_workerPlayUrl(comVideo, labelNum) {
  if (!pbn_STREAM_WORKER || !comVideo) return "";
  var q = labelNum > 0 ? ("&q=" + labelNum) : "";
  return pbn_STREAM_WORKER + "/play?u=" + encodeURIComponent(comVideo) + q;
}

// 解析一部 PimpBunny 视频为可播行：嗅探行在前，Worker 档位行在后

async function pbn_resolveVideo(detailUrl, shortTitle) {
  try {
    var pageUrl = pbn_fixUrl(detailUrl);
    var html = await pbn_getText(pageUrl, pbn_SITE + "/");
    var stream = "";
    var vBlock = html.match(/<video[^>]*id="wpst-video"[^>]*>([\s\S]*?)<\/video>/)
      || html.match(/<video[^>]*>([\s\S]*?)<\/video>/);
    if (vBlock) {
      var sre = /<source[^>]*src="([^"]+)"[^>]*>/g;
      var sm;
      var srcs = [];
      while ((sm = sre.exec(vBlock[1])) !== null) {
        var u = pbn_fixUrl(sm[1]);
        if (u && srcs.indexOf(u) < 0) srcs.push(u);
      }
      stream = srcs[0] || "";
    }
    if (!stream) {
      var src2 = html.match(/<source[^>]*src="([^"]+stream\/video\.mp4[^"]*)"/)
        || html.match(/<source[^>]*src="([^"]+\.mp4[^"]*)"/);
      if (src2) stream = pbn_fixUrl(src2[1]);
    }
    var comVideo = stream ? pbn_comVideoFromStream(stream) : "";
    if (!comVideo) return [];
    var suffix = shortTitle ? " · " + shortTitle : "";
    var rows = [];
    // 嗅探行（唯一当前能播的腿，1.0.5 真机已确认）：集上 videoUrl 就是 .com 页地址
    rows.push({ name: "PimpBunny · 站内播放（嗅探）" + suffix, url: comVideo, playerType: "app", customHeaders: { "User-Agent": pbn_UA, "Referer": pbn_COM + "/" } });
    // Worker 档位行（目前 /play 全 502，留作回落）
    var tiers = [1080, 720, 480];
    for (var i = 0; i < tiers.length; i++) {
      rows.push({ name: "PimpBunny · " + tiers[i] + "p" + suffix, url: pbn_workerPlayUrl(comVideo, tiers[i]), playerType: "system", customHeaders: { "User-Agent": pbn_UA } });
    }
    return rows;
  } catch (e) {
    return [];
  }
}


function pbn_shortTitleOf(s) {
  return pbn_t(s).slice(0, 40);
}


function pbn_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return pbn_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return pbn_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return pbn_t(v.link);
    if (typeof v.url === "string" && v.url) return pbn_t(v.url);
    if (typeof v.id === "string" && v.id) return pbn_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// 厂牌词元：AVDB 传 "Blacked.2026.11.14 …" 这类标题时，开头厂牌 + 日期
// 不是内容词；matchFull（relTokensOf）会把它算进匹配，覆盖率被压到
// 2/3 < 80%，全部候选被拒。去厂牌后保留全量词元口径（Pornhub stream
// buildCtx 同款）。

function pbn_studioOf(text) {
  var m = String(text || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  return m ? m[1].toLowerCase() : "";
}


async function pbn_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 PimpBunny 详情页 / .com 视频页：直接解析
    var direct = pbn_unwrapLink(params.item || params);
    if (!direct) direct = pbn_unwrapLink(params);
    if (direct && /pimpbunny\.net\//i.test(direct)) {
      return await pbn_resolveVideo(direct, "");
    }
    if (direct && /^https:\/\/pimpbunny\.com\/videos\/[^/]+\/$/.test(direct)) {
      return [{ name: "PimpBunny · 站内播放（嗅探）", url: direct, playerType: "app", customHeaders: { "User-Agent": pbn_UA, "Referer": pbn_COM + "/" } }];
    }
    // (b) 详情上下文：只按人名词元搜（番号搜恒 0 结果，跳过）
    var text = pbn_t(params.title) + " " + pbn_t(params.seriesName) + " " + pbn_t(params.description);
    var tokens = pbn_nameTokensOf(text);
    // 1.0.1：匹配用内容词（只从标题取，去 studio/停用词/年份），搜索词不动。
    var matchToks = pbn_contentTokensOf(pbn_t(params.title) + " " + pbn_t(params.seriesName), pbn_t(params.title) || pbn_t(params.seriesName));
    // 1.0.3：命中判定另用标题侧全量词元（含 2 字符/集数），避免泛词标题被判不中
    var matchFull = pbn_relTokensOf(pbn_t(params.title) + " " + pbn_t(params.seriesName));
    var _st = pbn_studioOf(pbn_t(params.title) || pbn_t(params.seriesName));
    if (_st) matchFull = matchFull.filter(function (w) { return w !== _st; });
    var actorToks = pbn_actorTokensFromDesc(pbn_t(params.description), matchToks);
    if (matchToks.length < 1) return [];
    // 1.0.5：搜索词也用去厂牌/日期的内容词（matchToks）。
    var query = matchToks.slice(0, 4).join(" ");
    var list = await pbn_searchPb(query);
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      if (pbn_itemRelevant(list[i].title, matchFull, actorToks)) kept.push(list[i]);
      if (kept.length >= 2) break;
    }
    var rows = [];
    for (var j = 0; j < kept.length && rows.length < 8; j++) {
      var r = await pbn_resolveVideo(kept[j].link, pbn_shortTitleOf(kept[j].title));
      for (var q = 0; q < r.length; q++) rows.push(r[q]);
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var beg_STORE = "https://store.externulls.com";

var beg_VIDEO = "https://video.beeg.com";

var beg_SITE = "https://beeg.com";

var beg_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

var beg_HLS = "https://beeg-hls.li768435813.workers.dev";


function beg_workerUrl(vid, tier) {
  return beg_HLS + "/play.m3u8?vid=" + encodeURIComponent(vid) + "&tier=" + encodeURIComponent(tier);
}


var beg__hlsLive = null;

var beg__hlsLiveAt = 0;

async function beg_hlsLive() {
  if (beg__hlsLive !== null && Date.now() - beg__hlsLiveAt < 600000) return beg__hlsLive;
  var ok = false;
  try {
    var res = await Widget.http.get(beg_HLS + "/", { headers: { "User-Agent": beg_UA } });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    ok = res && res.status === 200 && body.indexOf("-hls ok") >= 0;
  } catch (e) { ok = false; }
  beg__hlsLive = ok;
  beg__hlsLiveAt = Date.now();
  return ok;
}


function beg_t(v) {
  return String(v == null ? "" : v).trim();
}


async function beg_getJson(url) {
  try {
    var res = await Widget.http.get(url, {
      headers: { "User-Agent": beg_UA, "Referer": beg_SITE + "/", "Accept": "application/json,*/*" }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    if (!body) return null;
    try { return JSON.parse(body); } catch (e) { return null; }
  } catch (e) {
    return null;
  }
}


async function beg_getText(url) {
  try {
    var res = await Widget.http.get(url, {
      headers: { "User-Agent": beg_UA, "Referer": beg_SITE + "/" }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return body || "";
  } catch (e) {
    return "";
  }
}


function beg_titleOf(item) {
  var data = (item && item.file && Array.isArray(item.file.data)) ? item.file.data : [];
  for (var i = 0; i < data.length; i++) {
    var d = data[i];
    if (d && d.cd_column === "sf_name" && d.cd_value) return beg_t(d.cd_value);
  }
  return "";
}


function beg_itemToCard(item) {
  if (!item || !item.file || item.file.id == null) return null;
  var id = String(item.file.id);
  var title = beg_titleOf(item) || ("Beeg " + id);
  return { id: id, title: title, link: id };
}

// 标签 slug 查列表（参考模块 listByTag 同款，limit 24 第一页）

async function beg_listByTag(slug) {
  var arr = await beg_getJson(beg_STORE + "/tag/videos/" + encodeURIComponent(slug) + "?limit=24&offset=0");
  var items = Array.isArray(arr) ? arr : [];
  var list = [];
  for (var i = 0; i < items.length; i++) {
    var card = beg_itemToCard(items[i]);
    if (card) list.push(card);
  }
  return list;
}

// master 解析（参考模块 parseMaster 同款）

function beg_parseMaster(text) {
  var out = [];
  var seen = {};
  var lines = String(text || "").split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var s = beg_t(lines[i]);
    if (s.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
    var rm = s.match(/RESOLUTION=(\d+)x(\d+)/i);
    var height = rm ? parseInt(rm[2], 10) : 0;
    var url = "";
    for (var j = i + 1; j < lines.length && j <= i + 2; j++) {
      var u = beg_t(lines[j]);
      if (u && u.charAt(0) !== "#") { url = u; break; }
    }
    if (!url) continue;
    if (url.indexOf("//") === 0) url = "https:" + url;
    else if (url.charAt(0) === "/") url = beg_VIDEO + url;
    var label = height ? (height + "p") : "原画";
    if (seen[label]) continue;
    seen[label] = 1;
    out.push({ label: label, height: height, url: url });
  }
  out.sort(function (a, b) { return (b.height || 0) - (a.height || 0); });
  return out;
}

// 取某片的变体表（参考模块 fetchVariants 同款，模板/master 各重试一次）

async function beg_fetchVariants(id) {
  for (var att = 0; att < 2; att++) {
    var tpl = await beg_getText(beg_STORE + "/video/play_url/" + encodeURIComponent(id));
    var template = beg_t(tpl);
    if (template && template.indexOf("media=") >= 0) {
      var master = await beg_getText(beg_VIDEO + "/" + template);
      if (master.indexOf("#EXTM3U") >= 0) {
        var vs = beg_parseMaster(master);
        if (vs.length) return vs;
      }
    }
  }
  return [];
}

// 标题拉丁词元：拉丁/数字词 >=3 字符，去重（PimpBunny stream 同款）

function beg_nameTokensOf(text) {
  var t2 = String(text || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var seen = {};
  return toks.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
}

// 1.0.1 从严：内容词 = 标题词元去 studio/停用词/年份；studio 只进搜索词，不进匹配。

var beg_TITLE_STOPWORDS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "vol": 1, "episode": 1, "ep": 1, "part": 1 };

function beg_contentTokensOf(text, titleText) {
  var toks = beg_nameTokensOf(text);
  var out = [], seen = {};
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (beg_TITLE_STOPWORDS[w]) continue;
    if (/^\d+$/.test(w)) continue;
    if (seen[w]) continue; seen[w] = 1; out.push(w);
  }
  var m = String(titleText || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (m) {
    var studio = m[1].toLowerCase();
    out = out.filter(function (w) { return w !== studio; });
  }
  return out;
}
// 演员词元：描述里“、”连接的演员段中、出现在标题内容词里的词元（仅标题里有演员名时才作硬要求）。

function beg_actorTokensFromDesc(desc, titleToks) {
  var out = [];
  var parts = String(desc || "").split(/ · /);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("、") < 0) continue;
    var toks = beg_nameTokensOf(parts[i]);
    for (var j = 0; j < toks.length; j++) {
      if (titleToks.indexOf(toks[j]) >= 0 && out.indexOf(toks[j]) < 0) out.push(toks[j]);
    }
  }
  return out;
}

// ===== 1.0.3 统一相关性口径（全模块同一份，改这里就等于全改）=====
// 1.0.2 的「泛词只凑数」有两处硬伤：① 泛词表收得太宽（dripping/wet/cutie/
// bbc 都在里面），整条标题全是泛词时强词数为 0，同一部片反被判不匹配；
// ② 只要命中 3 个词元就过，同厂牌异片（"Me and My Best Friend" 撞
// "Best Friend Older Cock Temptation"）照样串台。1.0.3 改成「标题侧词元
// 覆盖率」判定，并保留归一后完全一致 / 长短语两条直通分支。

var beg_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };

// 泛词：只留没有辨识度的虚词与极泛词。dripping/wet/cutie/bbc/ultimate/
// seductress 这类承担片名辨识作用的词一律算强词。

var beg_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };

// 日期形（Studio.YYYY.MM.DD / 17.08.13 / 2026）不是内容词，先剥掉再切词，
// 免得候选标题省掉日期时覆盖率被拉低；但「Episode 3」这种集数要保留。

function beg_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function beg_relTokensOf(text) {
  var s = beg_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || beg_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function beg_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

// 词元近似相等：相同 / 互为前缀且都 ≥4 字符 / 单复数差异

function beg_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}

// 唯一相关性出口。tokens 应传「标题侧」词元（ctx.matchTokens），
// hay 为候选标题（可带 slug/番号）。
//   ① 归一后完全一致 → 命中（同一部片只差标点/大小写/全半角）
//   ② 标题侧词元覆盖 100% → 命中（候选多了女优名/厂牌前缀也认；
//      纯泛词标题须 ≥3 词元，否则「Best Friend」两个字就能撞整片库）
//   ③ 覆盖 ≥80% 且 ≥2 个强词命中 → 命中（站点换了少量词的同一部片）
//   ④ 其余一律否——不设「连续短语命中即过」的捷径：候选多一个集数/年份
//      数字时，短语照样能中，"Crash And Burn Episode 2" 会撞 Episode 3。

function beg_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = beg_relNorm(tl);
  if (hayNorm && hayNorm === beg_relNorm(a.join(" "))) return true;
  var b = beg_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (beg_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!beg_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  // 1.0.4：短标题（≤5 词元）光靠泛词凑满覆盖率仍会串台——实测
  // "Me and My Best Friend" 命中 XVideos 的 "... My best friend ..."（强词只有
  // blacked→black 前缀一项）。既然词元少，就要求至少 2 个强词才算同一部片。
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function beg_itemRelevant(title, tokens, actorToks) {
  return beg_relMatch(title, tokens, actorToks);
}

// 解析一部 Beeg 视频为可播行：Worker 档位行在前（变体表取得到时按档位
// 出行，最多 3 档），Worker 不活时补最高档直连行；变体表取不到时只回
// 一条 Worker 自动行（Worker 侧现解，绝不空手回）

async function beg_resolveVideo(id, shortTitle) {
  try {
    var suffix = shortTitle ? " · " + shortTitle : "";
    var variants = [];
    try { variants = await beg_fetchVariants(id); } catch (e) { variants = []; }
    var rows = [];
    if (variants.length) {
      var alive = false;
      try { alive = await beg_hlsLive(); } catch (e2) { alive = false; }
      var top = variants.slice(0, 3);
      for (var i = 0; i < top.length; i++) {
        rows.push({ name: "Beeg · " + top[i].label + suffix, url: beg_workerUrl(id, top[i].height ? String(top[i].height) : top[i].label), playerType: "system" });
      }
      if (!alive) {
        rows.push({ name: "Beeg · " + variants[0].label + "·直连" + suffix, url: variants[0].url, playerType: "system", customHeaders: { "User-Agent": beg_UA, "Referer": beg_SITE + "/" } });
      }
      return rows;
    }
    return [{ name: "Beeg · 自动" + suffix, url: beg_workerUrl(id, "自动"), playerType: "system" }];
  } catch (e) {
    return [{ name: "Beeg · 自动", url: beg_workerUrl(id, "自动"), playerType: "system" }];
  }
}


function beg_shortTitleOf(s) {
  return beg_t(s).slice(0, 40);
}


function beg_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return beg_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return beg_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return beg_t(v.link);
    if (typeof v.url === "string" && v.url) return beg_t(v.url);
    if (typeof v.id === "string" && v.id) return beg_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// 从 Beeg 视频页地址抠数字 id：https://beeg.com/video/<id> 等形态

function beg_idFromUrl(u) {
  var m = String(u || "").match(/beeg\.com\/.*?(\d{5,})/i)
    || String(u || "").match(/\/video\/(\d{5,})/i);
  return m ? m[1] : "";
}

// 厂牌词元：AVDB 传 "Blacked.2026.11.14 …" 这类标题时，开头厂牌 + 日期
// 不是内容词；matchFull（relTokensOf）会把它算进匹配，覆盖率被压到
// 2/3 < 80%，全部候选被拒。去厂牌后保留全量词元口径（Pornhub stream
// buildCtx 同款）。

function beg_studioOf(text) {
  var m = String(text || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  return m ? m[1].toLowerCase() : "";
}


async function beg_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 Beeg 视频 id / 视频页地址 / 集对象：直接解析
    var direct = beg_unwrapLink(params.item || params);
    if (!direct) direct = beg_unwrapLink(params);
    if (direct) {
      // 变体入口 <id>@@V:<label>（参考模块 loadResource 同款）
      var at = direct.indexOf("@@V:");
      if (at >= 0) {
        var vid = direct.slice(0, at);
        var want = direct.slice(at + 4);
        var tierParam = (want && want !== "自动") ? want : "自动";
        var rows = [{ name: "Beeg · " + (want || "自动"), url: beg_workerUrl(vid, tierParam), playerType: "system" }];
        try {
          var variants = await beg_fetchVariants(vid);
          if (variants && variants.length) {
            var hit = null;
            if (want && want !== "自动") {
              for (var i = 0; i < variants.length; i++) {
                if (variants[i].label === want) { hit = variants[i]; break; }
              }
              if (!hit) {
                for (var j = 0; j < variants.length; j++) {
                  if (String(variants[j].height) === String(want).replace(/p$/i, "")) { hit = variants[j]; break; }
                }
              }
            }
            if (!hit) hit = variants[0];
            if (hit) {
              rows[0].name = "Beeg · " + hit.label;
              rows[0].url = beg_workerUrl(vid, hit.height ? String(hit.height) : hit.label);
              var alive = false;
              try { alive = await beg_hlsLive(); } catch (e2) { alive = false; }
              if (!alive) {
                rows.push({ name: "Beeg · " + hit.label + "·直连", url: hit.url, playerType: "system", customHeaders: { "User-Agent": beg_UA, "Referer": beg_SITE + "/" } });
              }
            }
          }
        } catch (e) { /* 现取失败也留 Worker 行 */ }
        return rows;
      }
      // 直链 m3u8 原样回传
      if (/\.m3u8(\?|#|$)/i.test(direct)) {
        return [{ name: "Beeg · 播放", url: direct, playerType: "system", customHeaders: { "User-Agent": beg_UA, "Referer": beg_SITE + "/" } }];
      }
      // 裸数字 id
      if (/^\d+$/.test(direct)) {
        return await beg_resolveVideo(direct, "");
      }
      // Beeg 视频页地址
      var vid2 = beg_idFromUrl(direct);
      if (vid2) {
        return await beg_resolveVideo(vid2, "");
      }
    }
    // (b) 详情上下文：欧美片无番号，只按标题词元走标签 slug 查
    var text = beg_t(params.title) + " " + beg_t(params.seriesName) + " " + beg_t(params.description);
    var tokens = beg_nameTokensOf(text).slice(0, 4);
    // 1.0.1：匹配用内容词（只从标题取，去 studio/停用词/年份），搜索词不动。
    var matchToks = beg_contentTokensOf(beg_t(params.title) + " " + beg_t(params.seriesName), beg_t(params.title) || beg_t(params.seriesName));
    // 1.0.3：命中判定另用标题侧全量词元（含 2 字符/集数），避免泛词标题被判不中
    var matchFull = beg_relTokensOf(beg_t(params.title) + " " + beg_t(params.seriesName));
    var _st = beg_studioOf(beg_t(params.title) || beg_t(params.seriesName));
    if (_st) matchFull = matchFull.filter(function (w) { return w !== _st; });
    var actorToks = beg_actorTokensFromDesc(beg_t(params.description), matchToks);
    if (matchToks.length < 1) return [];
    // 1.0.5：搜索 slug 也用去厂牌的内容词（matchToks），不用含厂牌/
    // 日期 的 tokens——"blacked-2026-lonely-country" 这种 slug 查不到，
    // "blacked" 标签又会拉回一堆错片。
    var slugs = [matchToks.join("-")];
    for (var s = 0; s < matchToks.length; s++) {
      if (slugs.indexOf(matchToks[s]) < 0) slugs.push(matchToks[s]);
    }
    var kept = [];
    var seenId = {};
    for (var k = 0; k < slugs.length && kept.length < 2; k++) {
      var list = [];
      try { list = await beg_listByTag(slugs[k]); } catch (e) { list = []; }
      for (var i = 0; i < list.length; i++) {
        if (seenId[list[i].id]) continue;
        seenId[list[i].id] = 1;
        if (beg_itemRelevant(list[i].title, matchFull, actorToks)) kept.push(list[i]);
        if (kept.length >= 2) break;
      }
    }
    var rows = [];
    for (var j = 0; j < kept.length && rows.length < 8; j++) {
      var r = await beg_resolveVideo(kept[j].id, beg_shortTitleOf(kept[j].title));
      for (var q = 0; q < r.length; q++) rows.push(r[q]);
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var phb_BASE = "https://cn.pornhub.com";

var phb_HOSTS = ["https://cn.pornhub.com", "https://www.pornhub.com"];

var phb_WORKER = "https://pornhub-fetch.li768435813.workers.dev";

var phb_API_BASE = "https://www.pornhub.com/webmasters/search";

var phb_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";


function phb_t(v) {
  return String(v == null ? "" : v).trim();
}


function phb_pageHeaders() {
  return {
    "User-Agent": phb_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };
}


function phb_playHeaders() {
  return {
    "User-Agent": phb_UA,
    "Origin": phb_BASE,
    "Referer": phb_BASE + "/"
  };
}

// 番号抽取（与字幕聚合 lai_subtitleagg 的 subExtractCode 同芯）
// 1.0.2 修（2026-11-23，真机错配坐实）：
//  ① 英文单词不再被当番号——1.0.1 的 /[A-Z]{2,10}[- ]\d{2,8}/ 会把
//     "Uncensored · Japanese" + aid "659591" 拼成 "JAPANESE-659591"，
//     详情上下文里的 id/link 数字一进抽取文本就造出鬼番号，之后按番号
//     精确匹配必然落空，只剩宽松标题命中 → 全站错配（KIN8-3723 出
//     "Redhead massage therapist"）。
//  ② studio 日期形（Blacked.2026.11.14 / DigitalPlayground.26.11.19）
//     先按 Studio.YYYY.MM.DD 整段抹掉，不再产出 "BLACKED-2026"。
//  ③ 无竖杠形态的连写号（HEYZO1234 / 1PONDO123456）仍认，但要求 ≥3 位数字
//     且不是年份/日期残段。

function phb_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  // studio 日期形整段抹掉（Blacked.2026.11.14 → ""）
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    // 英文单词 + 年份/日期残段不是番号（BLACKED-2026 一类）
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    // 前缀必须是「看起来像厂牌缩写的」：含数字或 ≤6 字母的短码；"UNCENSORED"、
    // "JAPANESE"、"AMATEUR" 这类完整英文单词一律不认。
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}


function phb_looseOf(s) {
  return String(s || "").replace(/[-_\s.]/g, "").toLowerCase();
}

// 标题有效词元：拉丁/数字词 >=3 字符、汉字串 >=2 字（字幕聚合 titleTokensOf 同口径）

function phb_titleTokensOf(title) {
  var t2 = String(title || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var re2 = /[一-鿿]+/g;
  while ((m = re2.exec(t2)) !== null) if (m[0].length >= 2) toks.push(m[0]);
  return toks;
}

// 详情上下文：与字幕聚合 buildCtx 同口径取字段

function phb_buildCtx(params) {
  params = params || {};
  var rawFields = [params.title, params.seriesName, params.description].map(phb_t).filter(Boolean);
  // 1.0.2：id/link/url 不参与番号抽取——avdb 数字 id 与 javdb 短 id 拼进
  // 上下文会造出鬼番号（见 subExtractCode 注释），番号只从标题系字段取。
  var rawText = rawFields.join(" ");
  var titleText = phb_t(params.title) || phb_t(params.seriesName);
  var code = phb_subExtractCode(rawText) || phb_subExtractCode(titleText);
  // 欧美榜标题“Studio.YYYY.MM.DD”会被番号抽取误认成番号（如 BLACKED-2026）：
  // 字母段 ≥5 且数字段是年份（19xx/20xx）时不是番号，当无番号处理，走 studio 路。
  if (code && /^([A-Za-z]{5,})-((?:19|20)\d{2})(?:-\d+)*$/.test(code)) code = "";
  // 1.0.2：Studio.YY.MM.DD 形（blacked.17.08.03）同样误抽成 BLACKED-17——
  // 标题首词 + 日期形时抽出的“番号”一律作废（数字段是日期碎片，不是番号号段）。
  if (code) {
    var dm = String(titleText || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{1,4}[.\s]\d{1,2}/);
    if (dm && code.toLowerCase().indexOf(dm[1].toLowerCase()) === 0) code = "";
  }
  var tokens = phb_titleTokensOf(titleText + " " + phb_t(params.description));
  // 去掉番号本身拆出来的词元（如 ssis/001），免得拿番号碎片当标题词搜
  if (code) {
    var codeToks = code.toLowerCase().split("-");
    tokens = tokens.filter(function (w) { return codeToks.indexOf(w) < 0 && w !== phb_looseOf(code); });
  }
  var seen = {};
  tokens = tokens.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
  // studio 名：第一个纯字母词元（不带数字）——欧美榜标题如 Blacked.2026.11.14
  // 里，blacked 是 studio，2026/11/14 是日期，一律不进搜索词。
  var studio = "";
  for (var i = 0; i < tokens.length; i++) {
    if (/^[a-z]+$/.test(tokens[i])) { studio = tokens[i]; break; }
  }
  // 1.0.2：匹配词只从标题取（去 studio/停用词/年份），描述里的杂词不进匹配；
  // 演员词元只取标题里有的（描述“、”演员段 ∩ 标题匹配词）。
  var matchTokens = phb_relTokensOf(titleText);
  if (studio) matchTokens = matchTokens.filter(function (w) { return w !== studio; });
  var actorToks = phb_actorTokensFromDesc(phb_t(params.description), matchTokens);
  return { code: code, compact: code ? code.replace(/[-_]/g, "") : "", displayText: titleText, tokens: tokens, studio: studio, matchTokens: matchTokens, actorToks: actorToks, rawText: rawText };
}

// 严过滤：有番号时标题须含番号（原形或去横杠）；无番号时标题须含 studio 名
// （1.0.1：只搜 studio 一个词，相关性也只认 studio 名，不再数多词元命中）。
// 1.0.3 从严：修前 studio-only（只要标题含 studio 名即中）——同 studio 不同片
// 全中、真片反被拒（真片标题里没有 studio 名）。改内容词全短语/全中（≤2 个）/
// ≥3 中（>2 个）；标题里有的演员词元须命中 ≥1 个。番号路不动。

function phb_actorTokensFromDesc(desc, titleToks) {
  var out = [];
  var parts = String(desc || "").split(/ · /);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("、") < 0) continue;
    var toks = phb_titleTokensOf(parts[i]);
    for (var j = 0; j < toks.length; j++) {
      if (titleToks.indexOf(toks[j]) >= 0 && out.indexOf(toks[j]) < 0) out.push(toks[j]);
    }
  }
  return out;
}

// ===== 1.0.3 统一相关性口径（全模块同一份，改这里就等于全改）=====
// 1.0.2 的「泛词只凑数」有两处硬伤：① 泛词表收得太宽（dripping/wet/cutie/
// bbc 都在里面），整条标题全是泛词时强词数为 0，同一部片反被判不匹配；
// ② 只要命中 3 个词元就过，同厂牌异片（"Me and My Best Friend" 撞
// "Best Friend Older Cock Temptation"）照样串台。1.0.3 改成「标题侧词元
// 覆盖率」判定，并保留归一后完全一致 / 长短语两条直通分支。

var phb_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };

// 泛词：只留没有辨识度的虚词与极泛词。dripping/wet/cutie/bbc/ultimate/
// seductress 这类承担片名辨识作用的词一律算强词。

var phb_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };

// 日期形（Studio.YYYY.MM.DD / 17.08.13 / 2026）不是内容词，先剥掉再切词，
// 免得候选标题省掉日期时覆盖率被拉低；但「Episode 3」这种集数要保留。

function phb_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function phb_relTokensOf(text) {
  var s = phb_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || phb_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function phb_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

// 词元近似相等：相同 / 互为前缀且都 ≥4 字符 / 单复数差异

function phb_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}

// 唯一相关性出口。tokens 应传「标题侧」词元（ctx.matchTokens），
// hay 为候选标题（可带 slug/番号）。
//   ① 归一后完全一致 → 命中（同一部片只差标点/大小写/全半角）
//   ② 标题侧词元覆盖 100% → 命中（候选多了女优名/厂牌前缀也认；
//      纯泛词标题须 ≥3 词元，否则「Best Friend」两个字就能撞整片库）
//   ③ 覆盖 ≥80% 且 ≥2 个强词命中 → 命中（站点换了少量词的同一部片）
//   ④ 其余一律否——不设「连续短语命中即过」的捷径：候选多一个集数/年份
//      数字时，短语照样能中，"Crash And Burn Episode 2" 会撞 Episode 3。

function phb_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = phb_relNorm(tl);
  if (hayNorm && hayNorm === phb_relNorm(a.join(" "))) return true;
  var b = phb_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (phb_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!phb_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  // 1.0.4：短标题（≤5 词元）光靠泛词凑满覆盖率仍会串台——实测
  // "Me and My Best Friend" 命中 XVideos 的 "... My best friend ..."（强词只有
  // blacked→black 前缀一项）。既然词元少，就要求至少 2 个强词才算同一部片。
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function phb_itemRelevant(title, ctx) {
  if (ctx.code) {
    var tll = String(title || "").toLowerCase();
    if (tll.indexOf(String(ctx.code).toLowerCase()) >= 0) return true;
    if (phb_looseOf(title).indexOf(phb_looseOf(ctx.code)) >= 0) return true;
    return false;
  }
  return phb_relMatch(title, ctx.matchTokens || ctx.tokens, ctx.actorToks);
}


async function phb_fetchApiJson(apiUrl) {
  var urls = [apiUrl, phb_WORKER + "/?u=" + encodeURIComponent(apiUrl)];
  for (var i = 0; i < urls.length; i++) {
    try {
      var res = await Widget.http.get(urls[i], { headers: phb_pageHeaders() });
      var raw = res && res.data != null ? res.data : "";
      var j = (typeof raw === "object") ? raw : JSON.parse(String(raw));
      if (j && j.videos && j.videos.length) return j;
    } catch (e) { /* 换下一路 */ }
  }
  return null;
}


function phb_parseApiList(j) {
  var out = [];
  var vs = (j && j.videos) || [];
  for (var i = 0; i < vs.length; i++) {
    var v = vs[i] || {};
    var link = String(v.url || "");
    if (!link) continue;
    if (link.indexOf("http") !== 0) link = "https://www.pornhub.com" + link;
    // 1.0.5：留 tags/pornstars 文本，供 studio 归属判断（厂牌名一般只在
    // 标题里，tags 里不一定有，如 BLACKED 片 tags 里就没有 blacked）。
    var metaParts = [];
    var tg = v.tags || [], ps = v.pornstars || [];
    for (var a = 0; a < tg.length; a++) metaParts.push(String((tg[a] && tg[a].tag_name) || ""));
    for (var b = 0; b < ps.length; b++) metaParts.push(String((ps[b] && ps[b].pornstar_name) || ""));
    out.push({ title: String(v.title || link), link: link, meta: metaParts.join(" ").toLowerCase() });
  }
  return out;
}


async function phb_searchApi(keyword, page) {
  try {
    var j = await phb_fetchApiJson(phb_API_BASE + "?search=" + encodeURIComponent(keyword) + "&page=" + (page || 1));
    if (!j) return [];
    return phb_parseApiList(j);
  } catch (e) {
    return [];
  }
}

// 1.0.5：候选是否归属该 studio——标题含 studio 名，或 tags/演员里含 studio 名

function phb_mentionsStudio(item, studio) {
  if (!studio) return false;
  var s = String(studio).toLowerCase();
  if (String(item.title || "").toLowerCase().indexOf(s) >= 0) return true;
  if (String(item.meta || "").indexOf(s) >= 0) return true;
  return false;
}

// 详情页 flashvars mediaDefinitions 三层提取（原模块 extractMediaDefs 同款）

function phb_extractMediaDefs(html) {
  var m = html.match(/var flashvars_.* = \{(.*?)\};/);
  if (m && m[1]) {
    try {
      var fv = JSON.parse("{" + m[1] + "}");
      if (fv.mediaDefinitions && fv.mediaDefinitions.length) return fv.mediaDefinitions;
    } catch (_) {}
  }
  var idx = html.indexOf('"mediaDefinitions"');
  if (idx >= 0) {
    var arrStart = html.indexOf("[", idx);
    if (arrStart >= 0) {
      var depth = 0, inStr = false, esc = false, end = -1;
      for (var i = arrStart; i < html.length; i++) {
        var ch = html.charAt(i);
        if (inStr) {
          if (esc) esc = false;
          else if (ch === "\\") esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') { inStr = true; continue; }
        if (ch === "[" || ch === "{") depth++;
        if (ch === "]" || ch === "}") { depth--; if (depth === 0) { end = i; break; } }
      }
      if (end > arrStart) {
        try {
          var arr = JSON.parse(html.slice(arrStart, end + 1));
          if (arr && arr.length) return arr;
        } catch (_) {}
      }
    }
  }
  var urls = [];
  var seen = {};
  var re = /"videoUrl"\s*:\s*"([^"]+)"/g;
  var mm;
  while ((mm = re.exec(html)) !== null) {
    var u = mm[1].replace(/\\\//g, "/");
    if (/\/hls\//.test(u) && /master\.m3u8/.test(u) && !seen[u]) {
      seen[u] = 1;
      urls.push({ quality: "", videoUrl: u });
    }
  }
  return urls;
}

// master.m3u8 → variant 播单（原模块 toVariant 同款）

async function phb_toVariant(masterUrl) {
  try {
    var res = await Widget.http.get(masterUrl, { headers: phb_pageHeaders() });
    var body = res && res.data != null ? String(res.data) : "";
    if (body.indexOf("#EXTM3U") < 0) return masterUrl;
    var lines = body.split(/\r?\n/);
    var last = "";
    for (var i = 0; i < lines.length; i++) {
      var ln = phb_t(lines[i]);
      if (ln && ln.charAt(0) !== "#") last = ln;
    }
    if (!last) return masterUrl;
    if (/^https?:\/\//i.test(last)) return last;
    var base = masterUrl.split("?")[0];
    base = base.substring(0, base.lastIndexOf("/") + 1);
    var q = masterUrl.indexOf("?") >= 0 ? masterUrl.substring(masterUrl.indexOf("?")) : "";
    if (last.indexOf("?") >= 0) return base + last;
    return base + last + q;
  } catch (e) {
    return masterUrl;
  }
}

// 双镜像抓取详情页，直连失败走 pornhub-fetch Worker（原模块 fetchText 同款）

async function phb_fetchDetailHtml(url) {
  var path = String(url || "").replace(/^https?:\/\/[^\/]+/, "");
  if (path.charAt(0) !== "/") path = "/" + path;
  var i, t2;
  for (i = 0; i < phb_HOSTS.length; i++) {
    for (t2 = 0; t2 < 2; t2++) {
      try {
        var res = await Widget.http.get(phb_HOSTS[i] + path, { headers: phb_pageHeaders() });
        var body = res && res.data != null ? String(res.data) : "";
        if (body && body.length > 5000 && (body.indexOf("mediaDefinitions") >= 0 || body.indexOf("videoUrl") >= 0)) return body;
      } catch (e) { /* 换下一路 */ }
    }
  }
  for (i = 0; i < phb_HOSTS.length; i++) {
    try {
      var wres = await Widget.http.get(phb_WORKER + "/?u=" + encodeURIComponent(phb_HOSTS[i] + path), { headers: phb_pageHeaders() });
      var wbody = wres && wres.data != null ? String(wres.data) : "";
      if (wbody && wbody.length > 5000 && (wbody.indexOf("mediaDefinitions") >= 0 || wbody.indexOf("videoUrl") >= 0)) return wbody;
    } catch (e) { /* 换下一路 */ }
  }
  return "";
}

// 解析一部 Pornhub 视频为可播行（最多 3 档，高→低）

async function phb_resolveVideo(link, shortTitle) {
  try {
    // 1.0.6：主模块的集链接带 "@@PH:720p" 后缀，先砍掉再抓页，
    // 否则 Pornhub 对带后缀的地址回 302 空页，整路失败。
    link = String(link || "").split("@@")[0];
    var html = await phb_fetchDetailHtml(link);
    if (!html) return [];
    var defs = phb_extractMediaDefs(html) || [];
    defs = defs.filter(function (d) { return d && d.format === "hls" && d.videoUrl; });
    var seenH = {};
    var quals = [];
    for (var i = 0; i < defs.length; i++) {
      var h = parseInt(defs[i].height || defs[i].quality, 10) || 0;
      if (!h || seenH[h]) continue;
      seenH[h] = 1;
      quals.push({ h: h, name: h + "p", url: defs[i].videoUrl });
    }
    quals.sort(function (a, b) { return b.h - a.h; });
    quals = quals.slice(0, 3);
    var rows = [];
    for (var qi = 0; qi < quals.length; qi++) {
      var url = await phb_toVariant(quals[qi].url);
      if (!url) continue;
      rows.push({ name: "Pornhub · " + quals[qi].name + (shortTitle ? " · " + shortTitle : ""), url: url, playerType: "system", customHeaders: phb_playHeaders() });
    }
    return rows;
  } catch (e) {
    return [];
  }
}


function phb_shortTitleOf(s) {
  return phb_t(s).slice(0, 40);
}

// App 可能把集/卡片对象直接传给 loadResource，递归抠链接（原模块 unwrapLink 同款）

function phb_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return phb_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return phb_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return phb_t(v.link);
    if (typeof v.url === "string" && v.url) return phb_t(v.url);
    if (typeof v.id === "string" && v.id) return phb_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// 1.0.5：整包深扫，找第一个 Pornhub 视频页地址（view_video.php）。
// App 传参字段不固定（link/url/item.link/item.url/…），逐字段深扫，
// 避免只认第一个 link 字段而漏掉放在别处的 Pornhub 地址。

function phb_collectPornhubLinks(v) {
  var found = "";
  var depth = 0;
  (function scan(x) {
    if (found || x == null || depth > 4) return;
    if (typeof x === "string") {
      if (/pornhub\.com\/view_video\.php/i.test(x)) found = x;
      return;
    }
    if (typeof x !== "object") return;
    depth++;
    if (Array.isArray(x)) {
      for (var i = 0; i < x.length && !found; i++) scan(x[i]);
    } else {
      var keys = ["videoUrl", "link", "url", "id", "item"];
      for (var k = 0; k < keys.length && !found; k++) {
        if (x[keys[k]] != null) scan(x[keys[k]]);
      }
      if (!found) {
        for (var kk in x) {
          if (keys.indexOf(kk) < 0 && x[kk] != null) { scan(x[kk]); if (found) break; }
        }
      }
    }
    depth--;
  })(v);
  return found;
}


async function phb_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 Pornhub 视频页地址：整包深扫找 view_video.php 地址再解析。
    // 1.0.5：不再只认第一个 link 字段——App 可能把 Pornhub 地址放在 url、
    // item.link、item.url 等任意字段，逐个深扫，扫到就直接解析。
    var direct = phb_collectPornhubLinks(params);
    if (!direct) {
      var u = phb_unwrapLink(params.item || params) || phb_unwrapLink(params);
      if (u && /pornhub\.com\/view_video\.php/i.test(u)) direct = u;
    }
    if (direct) {
      // 1.0.6：砍 "@@PH:720p" 这类集链接后缀再解；直连 0 行时不直接
      // 回 []，往下走标题搜索兜底（1.0.5 在这里当场 return [] 是病根）。
      direct = String(direct).split("@@")[0];
      var drows = await phb_resolveVideo(direct, "");
      if (drows.length) return drows;
    }
    // (b) 详情上下文：按番号/标题搜
    var ctx = phb_buildCtx(params);
    var keys = [];
    if (ctx.code) { keys.push(ctx.code); keys.push(ctx.compact); }
    else {
      // 1.0.5：无番号欧美标题先搜内容词（同款修法见 XVideos 等 1.0.5）——
      // 只搜 studio 名时目标片常不在前 30 条里，直接 0 行；studio 只当后备。
      var contentQ = (ctx.matchTokens || []).slice(0, 4).join(" ");
      if (contentQ) keys.push(contentQ);
      if (ctx.studio) keys.push(ctx.studio);
    }
    if (!keys.length) return [];
    var rows = [];
    var triedLinks = {};
    for (var k = 0; k < keys.length && rows.length < 9; k++) {
      // 内容词 key 多翻一页（目标片可能在第 2 页），studio 后备只翻第 1 页
      var pages = (k === 0 && !ctx.code) ? [1, 2] : [1];
      for (var pg = 0; pg < pages.length && rows.length < 9; pg++) {
        var list = await phb_searchApi(keys[k], pages[pg]);
        var kept = [];
        for (var i = 0; i < list.length; i++) {
          if (phb_itemRelevant(list[i].title, ctx)) kept.push(list[i]);
          if (kept.length >= 3) break;
        }
        // 1.0.5：有 studio 时只解带 studio 的候选——同名异厂的片绝不当正片。
        if (ctx.studio && kept.length) {
          var pref = [];
          for (var q = 0; q < kept.length; q++) if (phb_mentionsStudio(kept[q], ctx.studio)) pref.push(kept[q]);
          if (pref.length) kept = pref;
          else kept = [];
        }
        for (var j = 0; j < kept.length && rows.length < 9; j++) {
          if (triedLinks[kept[j].link]) continue;
          triedLinks[kept[j].link] = 1;
          var r = await phb_resolveVideo(kept[j].link, phb_shortTitleOf(kept[j].title));
          for (var q2 = 0; q2 < r.length; q2++) rows.push(r[q2]);
        }
        if (rows.length) break;
      }
      if (rows.length) break;
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var ysp_BASE = "https://yesporn.vip";

var ysp_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

var ysp_YESPORN_FILE = "https://yesporn-file.li768435813.workers.dev";


function ysp_t(v) {
  return String(v == null ? "" : v).trim();
}


function ysp_decodeHtml(s) {
  var r = ysp_t(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  r = r.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); });
  r = r.replace(/&#x([0-9a-fA-F]+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
  return r;
}


function ysp_pageHeaders() {
  return {
    "User-Agent": ysp_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": ysp_BASE + "/"
  };
}


function ysp_playHeaders() {
  return {
    "User-Agent": ysp_UA,
    "Referer": ysp_BASE + "/"
  };
}


async function ysp_fetchText(url) {
  try {
    var res = await Widget.http.get(url, { headers: ysp_pageHeaders() });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return body || "";
  } catch (e) {
    return "";
  }
}


function ysp_absUrl(href) {
  var s = ysp_t(href);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === "/") return ysp_BASE + s;
  return ysp_BASE + "/" + s;
}

// 标题拉丁词元：拉丁/数字词 >=3 字符，去重（PimpBunny stream 同款）

function ysp_nameTokensOf(text) {
  var t2 = String(text || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var seen = {};
  return toks.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
}

// 内容词 = 标题词元去 studio/停用词/年份；studio 只进搜索词，不进匹配。

var ysp_TITLE_STOPWORDS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "vol": 1, "episode": 1, "ep": 1, "part": 1 };

function ysp_contentTokensOf(text, titleText) {
  var toks = ysp_nameTokensOf(text);
  var out = [], seen = {};
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (ysp_TITLE_STOPWORDS[w]) continue;
    if (/^\d+$/.test(w)) continue;
    if (seen[w]) continue; seen[w] = 1; out.push(w);
  }
  var m = String(titleText || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (m) {
    var studio = m[1].toLowerCase();
    out = out.filter(function (w) { return w !== studio; });
  }
  return out;
}

// 演员词元：描述里“、”连接的演员段中、出现在标题内容词里的词元（仅标题里有演员名时才作硬要求）。

function ysp_actorTokensFromDesc(desc, titleToks) {
  var out = [];
  var parts = String(desc || "").split(/ · /);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("、") < 0) continue;
    var toks = ysp_nameTokensOf(parts[i]);
    for (var j = 0; j < toks.length; j++) {
      if (titleToks.indexOf(toks[j]) >= 0 && out.indexOf(toks[j]) < 0) out.push(toks[j]);
    }
  }
  return out;
}

// ===== 与 XVideos/PimpBunny stream 同一份相关性口径 =====

var ysp_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };


var ysp_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };


function ysp_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function ysp_relTokensOf(text) {
  var s = ysp_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || ysp_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function ysp_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}


function ysp_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}


function ysp_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = ysp_relNorm(tl);
  if (hayNorm && hayNorm === ysp_relNorm(a.join(" "))) return true;
  var b = ysp_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (ysp_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!ysp_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function ysp_itemRelevant(title, tokens, actorToks) {
  return ysp_relMatch(title, tokens, actorToks);
}

// 列表解析（纯正则）：卡片 <a href="https://yesporn.vip/video/<id>/<slug>/" title="标题">。

function ysp_parseList(html) {
  var out = [];
  if (!html) return out;
  var seen = {};
  var re = /<a[^>]+href="(https:\/\/yesporn\.vip\/video\/\d+\/[^"]+\/)"[^>]*title="([^"]+)"[^>]*>/gi;
  var m;
  while ((m = re.exec(html))) {
    var link = m[1];
    var title = ysp_decodeHtml(m[2]);
    if (!link || !title || seen[link]) continue;
    seen[link] = 1;
    out.push({ title: title, link: link });
    if (out.length >= 60) break;
  }
  return out;
}


async function ysp_searchYesporn(query) {
  try {
    var q = String(query || "").trim();
    if (!q) return [];
    var html = await ysp_fetchText(ysp_BASE + "/search/" + encodeURIComponent(q) + "/");
    return ysp_parseList(html);
  } catch (e) {
    return [];
  }
}

// 详情页 flashvars 三档：video_url / video_alt_url / video_alt_url2
// 各配 *_text 档位名（480p/720p/1080p）。只取档位名（直链令牌已死），
// 行走 yesporn-file Worker（服务端现铸令牌取文件）。

function ysp_parseTiers(html) {
  var tiers = [];
  var seen = {};
  function g(re) {
    var mm = html.match(re);
    return mm ? mm[1] : "";
  }
  function push(label) {
    var n = parseInt(String(label || "").replace(/[^0-9]/g, ""), 10) || 0;
    if (!n || seen[n]) return;
    seen[n] = 1;
    tiers.push({ fmt: n, label: String(label).trim() || (n + "p") });
  }
  if (/video_url:\s*'function\/0\//.test(html)) push(g(/video_url_text:\s*'([^']+)'/));
  if (/video_alt_url:\s*'function\/0\//.test(html)) push(g(/video_alt_url_text:\s*'([^']+)'/));
  if (/video_alt_url2:\s*'function\/0\//.test(html)) push(g(/video_alt_url2_text:\s*'([^']+)'/));
  tiers.sort(function (a, b) { return b.fmt - a.fmt; });
  return tiers;
}


function ysp_vidOf(u) {
  var m = String(u || "").match(/\/video\/(\d+)\//);
  return m ? m[1] : "";
}


async function ysp_resolveVideo(link, shortTitle) {
  try {
    var vid = ysp_vidOf(link);
    if (!vid) return [];
    var html = await ysp_fetchText(link);
    if (!html) return [];
    var tiers = ysp_parseTiers(html);
    if (!tiers.length) tiers = [{ fmt: 720, label: "720p" }];
    var rows = [];
    for (var i = 0; i < tiers.length && rows.length < 3; i++) {
      var url = ysp_YESPORN_FILE + "/file?id=" + encodeURIComponent(vid) + "&fmt=" + tiers[i].fmt;
      rows.push({ name: "YesPorn · " + tiers[i].label + (shortTitle ? " · " + shortTitle : ""), url: url, playerType: "system", customHeaders: ysp_playHeaders() });
    }
    return rows;
  } catch (e) {
    return [];
  }
}


function ysp_shortTitleOf(s) {
  return ysp_t(s).slice(0, 40);
}


function ysp_isVideoPath(u) {
  return /yesporn\.vip\/video\/\d+\//i.test(String(u || ""));
}


function ysp_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return ysp_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return ysp_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return ysp_t(v.link);
    if (typeof v.url === "string" && v.url) return ysp_t(v.url);
    if (typeof v.id === "string" && v.id) return ysp_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}


async function ysp_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 YesPorn 视频页地址/集对象：直接解析
    var direct = ysp_unwrapLink(params.item || params);
    if (!direct) direct = ysp_unwrapLink(params);
    if (direct) {
      if (direct.indexOf(ysp_YESPORN_FILE) === 0) {
        return [{ name: "YesPorn · 播放", url: direct, playerType: "system", customHeaders: ysp_playHeaders() }];
      }
      if (ysp_isVideoPath(direct)) {
        return await ysp_resolveVideo(ysp_absUrl(direct), "");
      }
    }
    // (b) 详情上下文：欧美片无番号，只按标题词元搜
    var text = ysp_t(params.title) + " " + ysp_t(params.seriesName) + " " + ysp_t(params.description);
    var tokens = ysp_nameTokensOf(text).slice(0, 4);
    var matchToks = ysp_contentTokensOf(ysp_t(params.title) + " " + ysp_t(params.seriesName), ysp_t(params.title) || ysp_t(params.seriesName));
    var actorToks = ysp_actorTokensFromDesc(ysp_t(params.description), matchToks);
    if (matchToks.length < 1) return [];
    var query = tokens.join(" ");
    var list = await ysp_searchYesporn(query);
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      if (ysp_itemRelevant(list[i].title, matchToks, actorToks)) kept.push(list[i]);
      if (kept.length >= 2) break;
    }
    var rows = [];
    for (var j = 0; j < kept.length && rows.length < 8; j++) {
      var r = await ysp_resolveVideo(kept[j].link, ysp_shortTitleOf(kept[j].title));
      for (var q = 0; q < r.length; q++) rows.push(r[q]);
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var fkp_BASE = "https://www.4kporno.xxx";

var fkp_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";


function fkp_t(v) {
  return String(v == null ? "" : v).trim();
}


function fkp_decodeHtml(s) {
  var r = fkp_t(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  r = r.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); });
  r = r.replace(/&#x([0-9a-fA-F]+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
  return r;
}


function fkp_pageHeaders() {
  return {
    "User-Agent": fkp_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": fkp_BASE + "/"
  };
}


function fkp_playHeaders() {
  return {
    "User-Agent": fkp_UA,
    "Referer": fkp_BASE + "/"
  };
}


async function fkp_fetchText(url) {
  try {
    var res = await Widget.http.get(url, { headers: fkp_pageHeaders() });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return body || "";
  } catch (e) {
    return "";
  }
}


function fkp_absUrl(href) {
  var s = fkp_t(href);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === "/") return fkp_BASE + s;
  return fkp_BASE + "/" + s;
}

// 标题拉丁词元：拉丁/数字词 >=3 字符，去重（PimpBunny stream 同款）

function fkp_nameTokensOf(text) {
  var t2 = String(text || "").toLowerCase();
  var toks = [];
  var m, re = /[a-z0-9]+/g;
  while ((m = re.exec(t2)) !== null) if (m[0].length >= 3) toks.push(m[0]);
  var seen = {};
  return toks.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
}

// 1.0.1 从严：内容词 = 标题词元去 studio/停用词/年份；studio 只进搜索词，不进匹配。

var fkp_TITLE_STOPWORDS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "vol": 1, "episode": 1, "ep": 1, "part": 1 };

function fkp_contentTokensOf(text, titleText) {
  var toks = fkp_nameTokensOf(text);
  var out = [], seen = {};
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (fkp_TITLE_STOPWORDS[w]) continue;
    if (/^\d+$/.test(w)) continue;
    if (seen[w]) continue; seen[w] = 1; out.push(w);
  }
  var m = String(titleText || "").match(/^\s*([A-Za-z0-9]+)[.\s]\d{2,4}[.\s]\d{1,2}/);
  if (m) {
    var studio = m[1].toLowerCase();
    out = out.filter(function (w) { return w !== studio; });
  }
  return out;
}

// 演员词元：描述里“、”连接的演员段中、出现在标题内容词里的词元（仅标题里有演员名时才作硬要求）。

function fkp_actorTokensFromDesc(desc, titleToks) {
  var out = [];
  var parts = String(desc || "").split(/ · /);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("、") < 0) continue;
    var toks = fkp_nameTokensOf(parts[i]);
    for (var j = 0; j < toks.length; j++) {
      if (titleToks.indexOf(toks[j]) >= 0 && out.indexOf(toks[j]) < 0) out.push(toks[j]);
    }
  }
  return out;
}

// ===== 1.0.3 统一相关性口径（与 XVideos/PimpBunny stream 同一份）=====

var fkp_REL_STOP = { "the": 1, "a": 1, "an": 1, "and": 1, "or": 1, "but": 1, "for": 1,
  "with": 1, "from": 1, "of": 1, "to": 1, "in": 1, "on": 1, "at": 1, "by": 1,
  "as": 1, "is": 1, "are": 1, "was": 1, "were": 1, "be": 1, "this": 1, "that": 1, "it": 1 };


var fkp_GENERIC_TOKENS = { "the": 1, "and": 1, "for": 1, "with": 1, "from": 1, "of": 1,
  "to": 1, "in": 1, "on": 1, "at": 1, "this": 1, "that": 1, "me": 1, "my": 1,
  "you": 1, "your": 1, "her": 1, "his": 1, "she": 1, "he": 1, "it": 1, "is": 1,
  "are": 1, "was": 1, "were": 1, "has": 1, "had": 1, "have": 1, "all": 1, "any": 1,
  "very": 1, "more": 1, "most": 1, "just": 1, "when": 1, "who": 1, "how": 1,
  "why": 1, "does": 1, "did": 1, "get": 1, "got": 1, "like": 1, "take": 1,
  "takes": 1, "give": 1, "gives": 1, "want": 1, "wants": 1, "need": 1, "needs": 1,
  "do": 1, "not": 1, "out": 1, "into": 1, "over": 1, "one": 1, "two": 1,
  "best": 1, "friend": 1, "friends": 1, "older": 1, "big": 1, "cock": 1,
  "porn": 1, "video": 1, "sex": 1, "hot": 1, "new": 1, "amateur": 1,
  "uncensored": 1, "censored": 1, "episode": 1, "part": 1 };


function fkp_relStripDates(s) {
  return String(s || "")
    .replace(/\b\d{1,4}[.\-\/_]\d{1,2}[.\-\/_]\d{1,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ");
}


function fkp_relTokensOf(text) {
  var s = fkp_relStripDates(String(text || "").toLowerCase())
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ");
  var raw = s.split(" "), out = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i];
    if (!w || fkp_REL_STOP[w]) continue;
    if (/^\d+$/.test(w) && w.length >= 4) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (seen[w]) continue;
    seen[w] = 1; out.push(w);
  }
  return out;
}


function fkp_relNorm(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ").trim();
}


function fkp_relTokEq(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
    if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  }
  return false;
}


function fkp_relMatch(hay, tokens, actorToks) {
  var tl = String(hay || "");
  var a = (tokens && tokens.length) ? tokens : [];
  if (!a.length) return false;
  var hayNorm = fkp_relNorm(tl);
  if (hayNorm && hayNorm === fkp_relNorm(a.join(" "))) return true;
  var b = fkp_relTokensOf(tl), hits = 0, strong = 0;
  for (var i = 0; i < a.length; i++) {
    var w = a[i], ok = false;
    if (/[^\x00-\x7f]/.test(w)) {
      ok = hayNorm.indexOf(w) >= 0;
    } else {
      for (var j = 0; j < b.length; j++) { if (fkp_relTokEq(w, b[j])) { ok = true; break; } }
    }
    if (ok) { hits++; if (!fkp_GENERIC_TOKENS[w]) strong++; }
  }
  if (!hits) return false;
  var cov = hits / a.length, pass = false;
  var needStrong = a.length <= 5 ? 2 : 1;
  if (a.length <= 1) needStrong = 1;
  if (cov >= 1) pass = (a.length >= 3 || strong >= 1) && strong >= needStrong;
  else if (cov >= 0.8 && strong >= Math.max(2, needStrong)) pass = true;
  if (!pass) return false;
  actorToks = actorToks || [];
  if (actorToks.length) {
    var ah = 0;
    for (var k = 0; k < actorToks.length; k++) {
      if (tl.toLowerCase().indexOf(String(actorToks[k]).toLowerCase()) >= 0) ah++;
    }
    if (!ah) return false;
  }
  return true;
}


function fkp_itemRelevant(title, tokens, actorToks) {
  return fkp_relMatch(title, tokens, actorToks);
}

// 列表解析（纯正则）：卡片 <a href="/videos/<id>/<slug>/"> 内 <img alt="标题">
// 或 <a title="标题">；标题取 img alt（最全），无 alt 取 a title。

function fkp_parseList(html) {
  var out = [];
  if (!html) return out;
  var seen = {};
  var re = /<a[^>]*href="([^"]*\/videos\/\d+\/[^"\/]+\/?)"[^>]*>([\s\S]{0,1500}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var link = fkp_absUrl(m[1]);
    var inner = m[2];
    var title = "";
    var am = inner.match(/<img[^>]*alt="([^"]+)"/i);
    if (am) title = fkp_decodeHtml(am[1]);
    if (!title) {
      var tm = String(m[0]).match(/title="([^"]+)"/i);
      if (tm) title = fkp_decodeHtml(tm[1]);
    }
    if (!title) {
      title = fkp_decodeHtml(inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    }
    if (!link || !title || seen[link]) continue;
    seen[link] = 1;
    out.push({ title: title, link: link });
    if (out.length >= 60) break;
  }
  return out;
}


async function fkp_search4kporno(query) {
  try {
    var q = String(query || "").trim().replace(/\s+/g, "-").toLowerCase();
    if (!q) return [];
    var html = await fkp_fetchText(fkp_BASE + "/search/" + encodeURIComponent(q) + "/");
    return fkp_parseList(html);
  } catch (e) {
    return [];
  }
}

// 详情页提取播放信息：VideoJS <source src='...' label="2160p/720p/480p">
// （get_file 带签名，页内现取现用）。无 source 时取 ld+json contentUrl。

function fkp_extractSources(html) {
  var out = [], seen = {};
  var re = /<source[^>]*src=['"]([^'"]+)['"][^>]*label=["']([^"']+)["']/gi;
  var m;
  while ((m = re.exec(html))) {
    var url = fkp_t(m[1]);
    var label = fkp_t(m[2]);
    if (!url || seen[url]) continue;
    seen[url] = 1;
    var hm = label.match(/(\d{3,4})p/i);
    var h = hm ? parseInt(hm[1], 10) : 0;
    out.push({ name: label || (h ? h + "p" : "正片"), h: h, url: url });
  }
  if (!out.length) {
    var re2 = /<source[^>]*src=['"]([^'"]+\.mp4[^'"]*)['"]/gi;
    while ((m = re2.exec(html))) {
      var u2 = fkp_t(m[1]);
      if (!u2 || seen[u2]) continue;
      seen[u2] = 1;
      out.push({ name: "正片", h: 0, url: u2 });
    }
  }
  out.sort(function (a, b) { return (b.h - a.h); });
  return out;
}


async function fkp_resolveVideo(link, shortTitle) {
  try {
    var html = await fkp_fetchText(link);
    if (!html) return [];
    var srcs = fkp_extractSources(html);
    var rows = [];
    for (var i = 0; i < srcs.length && rows.length < 3; i++) {
      rows.push({ name: "4kPorno · " + srcs[i].name + (shortTitle ? " · " + shortTitle : ""), url: srcs[i].url, playerType: "system", customHeaders: fkp_playHeaders() });
    }
    return rows;
  } catch (e) {
    return [];
  }
}


function fkp_shortTitleOf(s) {
  return fkp_t(s).slice(0, 40);
}


function fkp_isVideoPath(u) {
  return /\/videos\/\d+\//i.test(String(u || ""));
}


function fkp_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return fkp_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return fkp_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return fkp_t(v.link);
    if (typeof v.url === "string" && v.url) return fkp_t(v.url);
    if (typeof v.id === "string" && v.id) return fkp_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}


async function fkp_loadResource(params) {
  try {
    params = params || {};
    // (a) 直接是 4kPorno 视频页地址/集对象：直接解析
    var direct = fkp_unwrapLink(params.item || params);
    if (!direct) direct = fkp_unwrapLink(params);
    if (direct) {
      if (/\.mp4(\?|$)/i.test(direct)) {
        return [{ name: "4kPorno · MP4", url: direct, playerType: "system", customHeaders: fkp_playHeaders() }];
      }
      if (fkp_isVideoPath(direct)) {
        return await fkp_resolveVideo(fkp_absUrl(direct), "");
      }
    }
    // (b) 详情上下文：欧美片无番号，只按标题词元搜
    var text = fkp_t(params.title) + " " + fkp_t(params.seriesName) + " " + fkp_t(params.description);
    var tokens = fkp_nameTokensOf(text).slice(0, 4);
    var matchToks = fkp_contentTokensOf(fkp_t(params.title) + " " + fkp_t(params.seriesName), fkp_t(params.title) || fkp_t(params.seriesName));
    var matchFull = fkp_relTokensOf(fkp_t(params.title) + " " + fkp_t(params.seriesName));
    var actorToks = fkp_actorTokensFromDesc(fkp_t(params.description), matchToks);
    if (matchToks.length < 1) return [];
    var query = tokens.join(" ");
    var list = await fkp_search4kporno(query);
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      if (fkp_itemRelevant(list[i].title, matchFull, actorToks)) kept.push(list[i]);
      if (kept.length >= 2) break;
    }
    var rows = [];
    for (var j = 0; j < kept.length && rows.length < 8; j++) {
      var r = await fkp_resolveVideo(kept[j].link, fkp_shortTitleOf(kept[j].title));
      for (var q = 0; q < r.length; q++) rows.push(r[q]);
    }
    return rows;
  } catch (e) {
    return [];
  }
}
