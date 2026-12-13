// JAV聚合3 stream 资源模块 for REX (lai_stream_jav_agg3 v1.0.2)
// 22 腿大聚合拆分之其一（2026-11-30）：22 腿并行太慢，拆成 6 个 4 腿聚合，
// 本模块只含 AV01、HornyJav、JavCC、JavCT 4 条腿，逻辑与大聚合一致（无码优先、720p+、去重、上限 24 行）。
// 1.0.2（2026-11-30）：修抽取器的定义顺序 bug——之前按字母顺序拼腿，
// 顶层 var 初始化引用排在后面的 var（如 API_SEARCH = HOST + ...）
// 会拿到 undefined，Eporner/JavGG/JavHD/JavHD.Today/JavNeon 5 条腿
// 的地址/请求头是错的；现按源文件顺序拼，已全修好。
// 按番号聚合 zip 里全部 22 个 JAV 源站的播放行（22 条腿）：
//   MissAV（无码流出优先）、JavTiful（无码优先）、JavLust、JavTubs、
//   Ero（去码版）、123AV（无码流出）、Manko（无码流出/无码破解/减码）、
//   7MMTV、AV01、HornyJav、JavCC、JavCT、JavDO、JavGG、JavHD、
//   JavHD.Today、JavHey、JavMove、JavNeon、JavPlayer、JavRate、OpenLoad。
// Beeg 不在内（欧美站、按标题匹配、没有番号，聚合不了）。
// 各腿逻辑原样取自对应的 stream 模块（见腿前缀：msv_/jtf_/jlu_/jtb_/
// ero_/oav_/mko_/smt_/av1_/hjv_/jcc_/jct_/jdo_/jgg_/jhd_/jht_/jhy_/
// jmv_/jne_/jpl_/jrt_/opl_），只改名防冲突、不改行为；聚合层只做三件事：
//   ① 7 腿并行跑（总耗时 = 最慢那条腿），单腿失败不影响其他腿；
//   ② 无码优先排序：无码流出(2) > 无码破解/无码/去码/减码(1) > 有码(0)，
//      同档内 1080p 在前；同地址去重；最多 24 行；
//   ③ 只保留 720p 及以上的线路（档位未知的自适应/原画/FHD 行保留）。
// 不含 Beeg（欧美站、按标题匹配、没有番号，聚合不了）。
// 纯 JS，无 setTimeout/TextDecoder/Buffer；全部取数包 try/catch。

WidgetMetadata = {
  id: "lai_stream_jav_agg3",
  title: "JAV聚合3",
  version: "1.0.3",
  requiredVersion: "0.0.1",
  description: "JAV聚合3 stream：按番号聚合 AV01、HornyJav、JavCC、JavCT 播放源（无码优先，无匹配返回空）",
  author: "lai",
  site: "https://missav.live",
  globalParams: [],
  modules: [
    {
      id: "loadResource",
      title: "JAV聚合播放源",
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

function aggTextOf(params) {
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

// 番号提取（与各腿 subExtractCode 同口径的紧凑版）：FC2-PPV / HEYZO /
// CARIBBEANCOM / 数字码 / 标准 XX-000 形。只认番号，不认标题词。
function aggCodeOf(params) {
  var s = aggTextOf(params);
  var m = s.match(/FC2[-_ ]?PPV[-_ ]?\d+/i)
    || s.match(/HEYZO[-_ ]?\d{3,5}/i)
    || s.match(/CARIBBEANCOM(?:PR)?[-_ ]?\d{6}[-_ ]?\d{2,4}/i)
    || s.match(/KIN8[-_ ]?\d{3,5}/i)
    || s.match(/\b\d{6}[-_]\d{2,4}\b/)
    || s.match(/\b[A-Z]{2,10}[-_ ]?\d{2,5}\b/i);
  if (!m) return "";
  var c = String(m[0]).toUpperCase().replace(/[\s_]+/g, "-");
  return c;
}

// 档位：无码流出 2；无码破解/无码/去码/减码 1；其余 0。
function aggTierOf(name) {
  var n = String(name || "");
  if (/无码流出/.test(n)) return 2;
  if (/无码破解/.test(n)) return 2;
  if (/无码|去码|减码|Reducing Mosaic|Uncensored/i.test(n)) return 1;
  return 0;
}

// 清晰度高度；-1 = 行名里没写档位（自适应/原画/FHD 除外，见下）。
function aggQualityOf(name) {
  var n = String(name || "");
  var m = n.match(/(\d{3,4})\s*p\b/i);
  if (m) return parseInt(m[1], 10);
  if (/FHD/i.test(n)) return 1080;
  if (/原画/.test(n)) return 1080;
  return -1;
}

var AGG_LEGS = [
  { name: "AV01", fn: av1_loadResource },
  { name: "HornyJav", fn: hjv_loadResource },
  { name: "JavCC", fn: jcc_loadResource },
  { name: "JavCT", fn: jct_loadResource }
];

async function aggregateRows(params) {
  try {
    params = params || {};
    if (!aggCodeOf(params)) return [];
    var settled = await Promise.all(AGG_LEGS.map(function (leg) {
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
        if (r.playerType === "app" && !/\.(m3u8|mp4)(\?|$)/i.test(r.url) && r.url.indexOf("/f4?") < 0 && r.url.indexOf("/v?") < 0 && r.url.indexOf("relay") < 0) continue;
        if (!r.name) r.name = AGG_LEGS[i].name + " 播放";
        var q = aggQualityOf(r.name || "");
        if (q >= 0 && q < 720) continue;
        tagged.push({ row: r, tier: aggTierOf(r.name || ""), quality: q < 0 ? 0 : q, isApp: r.playerType === "app" });
      }
    }
    tagged.sort(function (a, b) {
      if (b.tier !== a.tier) return b.tier - a.tier;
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
  return await aggregateRows(params || {});
}

async function search(params) {
  try {
    params = params || {};
    var wd = String(params.keyword || params.wd || "");
    if (!wd) return [];
    var rows = await aggregateRows(params);
    return rows.map(function (r, i) {
      return {
        id: r.url,
        type: "url",
        title: r.name || ("JAV聚合 " + (i + 1)),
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


var av1_API = "https://www.av01.media/api/v1";

var av1_SITE = "https://www.av01.media";

var av1_GEO_URL = "https://files.iw01.xyz/edge/geo.js?json";

var av1_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
// 播单代理 Worker v2（见同目录 av01-hls-worker-v2.js，需用户部署；域名 https://av01-hls.li768435813.workers.dev）：
// v2 按播放器 IP 签发 JWT，分片改写为直链，不再代理分片（v1 的 /seg 结构上必 403）。
// 中转行是次选；首选是模块在手机侧现铸的直连行（猫源同款）。

var av1_HLS = "https://av01-hls.li768435813.workers.dev";
// 档位直交 Worker 地址：/play.m3u8?vid=<vid>&tier=<档位数字>（"原画" 传 "原画"，Worker 侧映射为 0）。
// Worker 服务端现铸 IP 绑定 JWT（120 秒缓存）取分片；模块侧不要自己拼直链、不要传 comp=true（403）。

function av1_workerUrl(vid, tier, token) {
  var u = av1_HLS + "/play.m3u8?vid=" + encodeURIComponent(vid) + "&tier=" + encodeURIComponent(tier);
  if (token) u += "&t=" + encodeURIComponent(token);
  return u;
}
// 触发变体播单生成并确认完整 VOD（有 ENDLIST）：生成未完成时播放器会当直播，
// 表现为不从头播、不能快进。取一次播单，无 ENDLIST 等 1.5 秒再取一次。

async function av1_primeVariant(vurl) {
  try {
    var txt = await av1_getText(vurl);
    if (txt && txt.indexOf("#EXTM3U") >= 0 && txt.indexOf("#EXT-X-ENDLIST") < 0) {
      await new Promise(function (r) { if (typeof setTimeout === "function") setTimeout(r, 1500); else r(); });
      await av1_getText(vurl);
    }
  } catch (e) { /* 触发失败不阻断出 行 */ }
}

var av1__geoCache = null;

var av1__geoCacheAt = 0;


function av1_t(v) {
  return String(v == null ? "" : v).trim();
}


function av1_clean(s) {
  return av1_t(s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
}

// base64url 解码（纯 JS，无 Buffer）

var av1_B64CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function av1_b64urlDecode(str) {
  str = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  var out = "";
  var buf = 0, bits = 0;
  for (var i = 0; i < str.length; i++) {
    var c = str.charAt(i);
    if (c === "=") break;
    var v = av1_B64CHARS.indexOf(c);
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buf >> bits) & 0xff);
    }
  }
  return out;
}


function av1_b64decodeUtf8(str) {
  var raw = av1_b64urlDecode(str);
  var out = "";
  for (var i = 0; i < raw.length; i++) {
    var c = raw.charCodeAt(i);
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c >= 0xc0 && c < 0xe0 && i + 1 < raw.length) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (raw.charCodeAt(i + 1) & 0x3f));
      i++;
    } else if (c >= 0xe0 && i + 2 < raw.length) {
      out += String.fromCharCode(((c & 0x0f) << 12) | ((raw.charCodeAt(i + 1) & 0x3f) << 6) | (raw.charCodeAt(i + 2) & 0x3f));
      i += 2;
    }
  }
  return out;
}


async function av1_getJson(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": av1_UA, "Accept": "application/json, */*", "Referer": av1_SITE + "/" } });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    if (!body) return null;
    try { return JSON.parse(body); } catch (e) { return null; }
  } catch (e) { return null; }
}


async function av1_getText(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": av1_UA, "Referer": av1_SITE + "/" } });
    return res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
  } catch (e) { return ""; }
}

// geo.js?json 返回 token_v2/expires/ip/access_token，9 分钟缓存

async function av1_getGeo() {
  if (av1__geoCache && Date.now() - av1__geoCacheAt < 540000) return av1__geoCache;
  var g = await av1_getJson(av1_GEO_URL, { "User-Agent": av1_UA, "Accept": "application/json" });
  if (g) {
    av1__geoCache = g;
    av1__geoCacheAt = Date.now();
    return g;
  }
  return null;
}

// 手机侧现铸 CDN token（猫源 getCdnToken 同款）：geo.js 给 token_v2/expires/ip，
// cdn-access 换 JWT（1 小时，绑 geo.ip = 手机 IP）。返回 { token, hot } 或 null。

async function av1_getCdnToken(vid) {
  var geo = await av1_getGeo();
  if (!geo) return null;
  var qa = "token_v2=" + encodeURIComponent(geo.token_v2 || "")
    + "&expires=" + encodeURIComponent(geo.expires || "")
    + "&ip=" + encodeURIComponent(geo.ip || "");
  var cj = await av1_getJson(av1_API + "/videos/" + vid + "/cdn-access?" + qa);
  var token = (cj && cj.access_token) || (cj && cj.token) || "";
  if (!token) return null;
  var hot = false;
  var parts = token.split(".");
  if (parts.length >= 2) {
    try {
      var payload = JSON.parse(av1_b64decodeUtf8(parts[1]));
      if (payload && payload.is_hot) hot = true;
    } catch (e) { /* ignore */ }
  }
  return { token: token, hot: hot };
}

// 变体 URI 拼签名地址：file = 变体 URI 末段，保留原有 ?ro=0 等参数（猫源 signVariantUrl 同款）

function av1_signVariantUrl(vid, rawUri, token) {
  var seg = String(rawUri || "").split("/").pop();
  var extra = "";
  var qpos = seg.indexOf("?");
  if (qpos > 0) {
    extra = seg.slice(qpos + 1);
    seg = seg.slice(0, qpos);
  }
  var signed = av1_API + "/videos/" + vid + "/manifest/" + seg + "?access_token=" + encodeURIComponent(token);
  if (extra) signed += "&" + extra;
  return signed;
}


function av1_coverOf(id, geo) {
  var base = "https://static.av01.tv/media/videos/tmb/" + id + "/1.jpg/format=webp/wlv=800";
  if (geo && geo.access_token) return base + "?access_token=" + encodeURIComponent(geo.access_token);
  return base;
}


function av1_parseListJson(j, geo) {
  var list = [];
  if (!j || !j.videos) return list;
  var arr = j.videos;
  for (var i = 0; i < arr.length; i++) {
    var v = arr[i];
    var id = v.id;
    if (!id) continue;
    var title = av1_clean((v.title_translations && (v.title_translations.cn || v.title_translations.zh || v.title_translations.en)) || v.title || v.dvd_id || String(id));
    var pic = av1_coverOf(id, geo);
    var dur = v.duration ? String(v.duration) : "";
    var link = av1_SITE + "/video/" + id;
    var dvd = av1_t(v.dvd_id || "");
    list.push({
      id: link,
      type: "url",
      title: title,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: link,
      description: dvd + (dvd && dur ? " · " : "") + dur,
      mediaType: "movie"
    });
  }
  return list;
}


function av1_emptyItem(msg) {
  return [{ id: "empty", type: "url", title: msg || "没有找到相关内容" }];
}


async function av1_loadList(params) {
  params = params || {};
  // 全覆盖派发：App 点 peoples/genreItems 可能调 loadList 传 peopleId/genreId
  // （actor:<id> / tag:<id> / 完整 URL / 裸名），直接走专属接口或分类。
  var pid = String(params.peopleId || params.people || params.actor || params.actorId || "").trim();
  var gid = String(params.genreId || params.genre || params.category || "").trim();
  var rawL = String(params.url || params.link || params.href || params.value || params.id || "").trim();
  var keyL = pid || gid || rawL;
  if (keyL) {
    var amL = keyL.match(/^actor:(\d+)$/);
    if (amL) {
      try {
        var geoAL = await av1_getGeo();
        var jAL = await av1_getJson(av1_API + "/videos/actress/" + amL[1] + "?page=" + (Math.max(1, parseInt(params.page, 10) || 1)) + "&limit=20");
        var listAL = av1_parseListJson(jAL, geoAL);
        if (Array.isArray(listAL) && listAL.length) return listAL;
      } catch (eAL) {}
      return av1_emptyItem("该演员暂无作品");
    }
    var gmL = keyL.match(/^tag:(\d+)$/);
    if (gmL) {
      try { return await av1_loadList({ sub: gmL[1], page: params.page }); } catch (eGL) { return av1_emptyItem("该分类暂无作品"); }
    }
    if (/\/tag\//i.test(keyL) || /^tag:/i.test(keyL)) {
      var tn = keyL.replace(/^tag:/i, "").split("/").pop() || "";
      try { tn = decodeURIComponent(tn); } catch (eT) {}
      try { return await av1_loadList({ sub: tn, page: params.page }); } catch (eT2) { return av1_emptyItem("该分类暂无作品"); }
    }
    // 裸名：先按演员搜，再按分类取。
    try {
      var swL = await av1_search({ keyword: keyL, page: params.page });
      if (Array.isArray(swL) && swL.some(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; })) return swL;
    } catch (eSL) {}
    try { return await av1_loadList({ sub: keyL, page: params.page }); } catch (eSL2) { return av1_emptyItem("未找到相关内容"); }
  }
  var zone = av1_t(params.zone || "latest");
  var tag = av1_t(params.sub || params.tag || "");
  if (tag) zone = "tag:" + tag;
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var url = "";
  if (zone === "latest" || zone === "hottest") {
    url = av1_API + "/videos/types/" + zone + "?page=" + page + "&limit=20";
  } else if (zone.indexOf("tag:") === 0) {
    url = av1_API + "/videos/tag/" + zone.slice(4) + "?page=" + page + "&limit=20";
  } else {
    return av1_emptyItem("未知的分类");
  }
  try {
    var geo = await av1_getGeo();
    var j = await av1_getJson(url);
    var list = av1_parseListJson(j, geo);
    return list.length ? list : av1_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


async function av1_search(params) {
  params = params || {};
  var wd = av1_t(params.keyword || params.wd || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!wd) return av1_emptyItem("请输入关键词");
  try {
    var res = await Widget.http.post(av1_API + "/videos/search?lang=cn", JSON.stringify({ query: wd, page: page, limit: 20 }), { headers: { "User-Agent": av1_UA, "Content-Type": "application/json", "Accept": "application/json, */*", "Referer": av1_SITE + "/" } });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    var j = null;
    try { j = JSON.parse(body); } catch (e) { j = null; }
    var geo = await av1_getGeo();
    var list = av1_parseListJson(j, geo);
    return list.length ? list : av1_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


function av1_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}


function av1_findTier(manifest, tier) {
  if (!manifest) return "";
  var body = manifest;
  // 各档变体行：#EXT-X-STREAM-INF:BANDWIDTH=...,RESOLUTION=1280x720\n<uri>
  var re = /#EXT-X-STREAM-INF:([^\n]*)\n([^\n]+)/g;
  var m;
  var best = "";
  while ((m = re.exec(body)) !== null) {
    var attrs = m[1] || "";
    var uri = av1_t(m[2] || "");
    if (!uri || uri.indexOf("#") === 0) continue;
    var rm = attrs.match(/RESOLUTION=(\d+)x(\d+)/);
    if (!rm) continue;
    var h = parseInt(rm[2], 10);
    if (h === tier) return uri;
    if (h < tier) best = uri;
  }
  if (best) return best;
  // 兜底：单变体 master（无 RESOLUTION），返回唯一非注释行
  var lines = body.split("\n");
  for (var i = 0; i < lines.length; i++) {
    var ln = av1_t(lines[i]);
    if (ln && ln.indexOf("#") !== 0 && ln.indexOf(".m3u8") !== -1) return ln;
  }
  return "";
}

// 详情：只现取 master 拿各档变体 URI（无 token 即可取），各档直交 Worker 地址，点播不再二次解析
// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 取该分类的全部影片，取不到则 search 回落）。

function av1_taxSlugOf(abs, isActress) {
  var path = String(abs || "").split("?")[0].split("#")[0];
  var vm = path.match(/\/(vodtype|vodshow)\/(\d+)/i);
  if (vm) return vm[2];
  var parts = path.replace(/^https?:\/\/[^/]+\//, "").split("/");
  var segs = [];
  for (var i = 0; i < parts.length; i++) { if (parts[i]) segs.push(parts[i]); }
  while (segs.length && (/^\d+\.html$/i.test(segs[segs.length - 1]) || /^\d+$/.test(segs[segs.length - 1]) || segs[segs.length - 1] === "page")) segs.pop();
  for (var j = 0; j < segs.length; j++) {
    if (/_(category|makersr)$/i.test(segs[j]) && segs[j + 2]) return segs[j + 2];
  }
  if (!segs.length) return "";
  var last = segs[segs.length - 1];
  if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(last)) return "";
  return last;
}

function av1_taxNameFromUrl(url) {
  var s = String(url || "");
  if (s.indexOf("actor:") === 0) return s.slice(6);
  if (s.indexOf("tag:") === 0) return s.slice(4);
  if (s.indexOf("g:") === 0) return s.slice(2);
  var seg = av1_taxSlugOf(s, false);
  var name = seg;
  try { name = decodeURIComponent(seg); } catch (e) { name = seg; }
  return String(name || "").replace(/\+/g, " ").trim();
}

async function av1_taxPrimaryWorks(url, name, isActress) {
  var u = String(url || "");
  // 数字 ID 直接走专属接口（实测干净）：actor:<id> -> /videos/actress/<id>；tag:<id> -> /videos/tag/<id>。
  var am = u.match(/^actor:(\d+)$/);
  if (am) {
    try {
      var geoA = await av1_getGeo();
      var jA = await av1_getJson(av1_API + "/videos/actress/" + am[1] + "?page=1&limit=20");
      var listA = av1_parseListJson(jA, geoA);
      if (Array.isArray(listA) && listA.length) return listA;
    } catch (eA) {}
    return [];
  }
  var gm = u.match(/^tag:(\d+)$/);
  if (gm) {
    try { return await av1_loadList({ sub: gm[1], page: 1 }); } catch (eG) { return []; }
  }
  // 名字 token（无数字 ID）：走分类/搜索回落。
  try { return await av1_loadList({ sub: name, page: 1 }); } catch (e) { return []; }
}

async function av1_taxRouteDetail(url, isActress, nameHint) {
  var name = av1_taxNameFromUrl(url);
  // 数字 ID token（如 actor:131154）时，标题用调用方给的名字（peoples 项 title），
  // 否则标题会显示成数字 ID。
  if (/^(actor|tag):\d+$/.test(String(url || "")) && nameHint) name = nameHint;
  var works = [];
  try { works = await av1_taxPrimaryWorks(url, name, isActress) || []; } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = works.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
  if (!real.length) {
    try { var sw = await av1_search({ keyword: name }); if (Array.isArray(sw)) works = sw; } catch (e2) {}
    real = (works || []).filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
  }
  return { id: url, type: "detail", mediaType: "movie", title: name || (isActress ? "演员" : "分类"), link: url, description: (isActress ? "演员" : "分类") + " · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}


function av1_extractTaxonomyFromJson(det) {
  var peoples = [];
  var genreItems = [];
  if (!det || typeof det !== "object") return { peoples: peoples, genreItems: genreItems };
  var aKeys = ["actresses", "actress", "actors", "actor", "stars", "star", "performers", "performer"];
  var gKeys = ["tags", "tag", "genres", "genre", "categories", "category", "labels", "label", "maker", "studio"];
  var seenP = {};
  var seenG = {};
  var ki;
  var vi;
  for (ki = 0; ki < aKeys.length; ki++) {
    var av = det[aKeys[ki]];
    if (!av) continue;
    var arr = Array.isArray(av) ? av : [av];
    for (vi = 0; vi < arr.length; vi++) {
      var an = "";
      var aid = "";
      if (typeof arr[vi] === "string") an = arr[vi];
      else if (arr[vi] && typeof arr[vi] === "object") {
        an = (arr[vi].name_translations && (arr[vi].name_translations.cn || arr[vi].name_translations.zh)) || arr[vi].name || arr[vi].title || "";
        aid = arr[vi].id != null ? String(arr[vi].id) : "";
      }
      an = av1_clean(String(an || ""));
      if (!an || an.length > 40 || seenP[an]) continue;
      seenP[an] = 1;
      // 演员用数字 ID（actor:<id>），点按走 /videos/actress/<id> 专属接口（实测干净）；
      // 无 ID 时才用名字（actor:<名>），点按走名字搜索回落。
      var atok = aid && /^\d+$/.test(aid) ? ("actor:" + aid) : ("actor:" + an);
      peoples.push({ id: atok, title: an, name: an, link: atok, role: "演员" });
      if (peoples.length >= 20) break;
    }
    if (peoples.length >= 20) break;
  }
  for (ki = 0; ki < gKeys.length; ki++) {
    var gv = det[gKeys[ki]];
    if (!gv) continue;
    var garr = Array.isArray(gv) ? gv : [gv];
    for (vi = 0; vi < garr.length; vi++) {
      var gn = "";
      var gid = "";
      if (typeof garr[vi] === "string") gn = garr[vi];
      else if (garr[vi] && typeof garr[vi] === "object") {
        gn = (garr[vi].name_translations && (garr[vi].name_translations.cn || garr[vi].name_translations.zh)) || garr[vi].name || garr[vi].title || garr[vi].slug || "";
        gid = garr[vi].id != null ? String(garr[vi].id) : "";
      }
      gn = av1_clean(String(gn || ""));
      if (!gn || gn.length > 40 || seenG[gn]) continue;
      seenG[gn] = 1;
      // 分类用数字 ID（tag:<id>），点按走 /videos/tag/<id> 专属接口（实测干净）；
      // 无 ID 时才用名字（tag:<名>）。
      var gtok = gid && /^\d+$/.test(gid) ? ("tag:" + gid) : ("tag:" + gn);
      genreItems.push({ id: gtok, title: gn, link: gtok });
      if (genreItems.length >= 20) break;
    }
    if (genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


async function av1_loadDetail(link) {
  try {
    var raw = av1_unwrapLink(link);
    // App 可能只传一个只有 title/name、没有 link/id 的对象——unwrapLink 会得空串，
    // 这里用对象的 title/name 当裸名兜底。
    if (!raw && link && typeof link === "object") raw = String(link.title || link.name || "").trim();
    if (!raw) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    if (raw.indexOf("actor:") === 0 || raw.indexOf("tag:") === 0 || /\/tag\//i.test(raw)) {
      var nameHint = (link && typeof link === "object") ? String(link.title || link.name || "").trim() : "";
      return await av1_taxRouteDetail(raw, raw.indexOf("actor:") === 0, nameHint);
    }
    // 裸名兜底：App 点演员/分类可能只传名字（如 "七嶋舞"、"美乳"），不带 token 或 URL。
    // 先按演员搜，取到即回演员详情；没有再按分类取；都没有才继续走影片流程。
    if (!/^https?:\/\//i.test(raw) && raw.indexOf("/") < 0 && !/^\d{5,}/.test(raw)) {
      try {
        var swB = await av1_search({ keyword: raw });
        if (Array.isArray(swB) && swB.some(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; })) {
          var realB = swB.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
          return { id: raw, type: "detail", mediaType: "movie", title: raw, link: raw, description: "演员 · 共 " + realB.length + " 部作品", videoUrl: "", childItems: [], relatedItems: realB };
        }
      } catch (eB) {}
      try {
        var lwB = await av1_loadList({ sub: raw, page: 1 });
        if (Array.isArray(lwB) && lwB.some(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; })) {
          var realBG = lwB.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
          return { id: raw, type: "detail", mediaType: "movie", title: raw, link: raw, description: "分类 · 共 " + realBG.length + " 部作品", videoUrl: "", childItems: [], relatedItems: realBG };
        }
      } catch (eB2) {}
    }
    var vm = raw.match(/(\d{5,})/);
    var vid = vm ? vm[1] : raw;
    if (!vid) return { id: raw, type: "url", title: "解析失败", description: "链接为空" };
    var pageUrl = av1_SITE + "/video/" + vid;
    var det = await av1_getJson(av1_API + "/videos/" + vid);
    var master = await av1_getText(av1_API + "/videos/" + vid + "/manifest/master.m3u8");
    var name = "";
    var desc = "";
    var dvd = "";
    if (det) {
      name = av1_clean((det.title_translations && (det.title_translations.cn || det.title_translations.zh || det.title_translations.en)) || det.title || det.dvd_id || "");
      desc = av1_clean(det.description || (det.description_translations && (det.description_translations.cn || det.description_translations.en)) || "");
      dvd = av1_t(det.dvd_id || "");
    }
    if (!name) name = dvd || vid;
    var geo = await av1_getGeo();
    var pic = av1_coverOf(vid, geo);
    // 各档现解：master 里 RESOLUTION=1280x720 / 1920x1080 / 640x360，记下每档变体 URI
    var tiers = [];
    var seen = {};
    var re = /#EXT-X-STREAM-INF:([^\n]*)\n([^\n]+)/g;
    var m;
    while ((m = re.exec(master)) !== null) {
      var rm = (m[1] || "").match(/RESOLUTION=(\d+)x(\d+)/);
      if (!rm) continue;
      var h = parseInt(rm[2], 10);
      var label = h + "p";
      if (!seen[label]) {
        seen[label] = 1;
        tiers.push({ label: label, h: h, uri: av1_t(m[2] || "") });
      }
    }
    if (!tiers.length && master) {
      // 单变体 master：无 RESOLUTION，取唯一变体
      var lines = master.split("\n");
      for (var i = 0; i < lines.length; i++) {
        var ln = av1_t(lines[i]);
        if (ln && ln.indexOf("#") !== 0 && ln.indexOf(".m3u8") !== -1) { tiers.push({ label: "原画", h: 0, uri: ln }); break; }
      }
    }
    tiers.sort(function (a, b) { return b.h - a.h; });
    // 手机侧现铸 JWT（猫源同款）：token 失败则直连行不出，只留中转行；hot 决定 1080p 上限。
    var cdn = null;
    try { cdn = await av1_getCdnToken(vid); } catch (e) { cdn = null; }
    if (cdn) {
      var maxH = cdn.hot ? 1080 : 720;
      var kept = [];
      for (var ki = 0; ki < tiers.length; ki++) {
        if (tiers[ki].h <= maxH) kept.push(tiers[ki]);
      }
      if (!kept.length && tiers.length) {
        var sorted = tiers.slice().sort(function (a, b) { return a.h - b.h; });
        kept = [sorted[0]];
      }
      tiers = kept;
    }
    // 每档两集：直连行（签名变体播单，手机侧现铸 JWT，首选）+ 中转行（Worker v2，次选）。
    // 详情直接把最终地址写进每集的 videoUrl，点播不再二次解析；link/id 仍留懒链接作回落。
    var eps = [];
    var epItems = [];
    var seasonEps = [];
    var firstUrl = "";
    var epNo = 0;
    var pushEp = function (lab, id, videoUrl, playerType, customHeaders) {
      epNo++;
      eps.push({ name: lab, link: id });
      var se = { title: lab, episodeNumber: epNo };
      if (videoUrl) se.videoUrl = videoUrl;
      seasonEps.push(se);
      var item = {
        id: id,
        type: "url",
        title: lab,
        mediaType: "movie",
        posterPath: pic,
        link: id,
        episode: epNo,
        episodeNumber: epNo,
        seasonIndex: 1,
        seasonNumber: 1
      };
      if (videoUrl) {
        item.videoUrl = videoUrl;
        item.playerType = playerType || "system";
        if (customHeaders) item.customHeaders = customHeaders;
      }
      epItems.push(item);
      if (!firstUrl && videoUrl) firstUrl = videoUrl;
    };
    for (var i2 = 0; i2 < tiers.length; i2++) {
      var lab = tiers[i2].label;
      var tierParam = tiers[i2].h ? String(tiers[i2].h) : "原画";
      var baseId = pageUrl + "@@AV01:" + vid + ":" + lab;
      if (cdn && cdn.token && tiers[i2].uri) {
        var durl = av1_signVariantUrl(vid, tiers[i2].uri, cdn.token);
        pushEp(lab + "·直连", baseId, durl, "system", { "User-Agent": av1_UA, "Referer": av1_SITE + "/" });
      }
      var wurl = av1_workerUrl(vid, tierParam);
      pushEp(lab + "·中转", baseId, wurl, "system", null);
    }
    var result = {
      id: pageUrl,
      type: "detail",
      title: name,
      name: name,
      description: (dvd ? dvd + "\n" : "") + desc,
      mediaType: "movie",
      link: pageUrl,
      coverUrl: pic,
      posterPath: pic,
      backdropPath: pic,
      playerType: "app",
      videoUrl: firstUrl
    };
    if (eps.length) {
      result.episodes = eps;
      result.seasons = [{ seasonNumber: 1, title: "清晰度", name: "清晰度", episodes: seasonEps }];
      result.episodeItems = epItems;
      result.childItems = epItems;
    }
    var tax = av1_extractTaxonomyFromJson(det);
    if (tax.peoples.length) result.peoples = tax.peoples;
    if (tax.genreItems.length) result.genreItems = tax.genreItems;
    return result;
  } catch (e) {
    return { id: av1_unwrapLink(link) || "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// loadResource：@@AV01:<id>:<label> -> [直连行（手机侧现铸 JWT，首选），中转行（Worker v2，次选）]。
// 现取失败也照样回中转行；整个函数绝不抛错（外层 loadResource 还有 try/catch 兜底）。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function av1_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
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
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function av1_avdbTierOf(name) {
  var av1_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(av1_t)) return 1;
  return 0;
}

function av1_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = av1_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof av1_unwrapLink === "function") ? av1_unwrapLink(params) : "";
    if (lk) {
      var c2 = av1_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function av1_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}
// ---- AVDB 外来流判定（补丁）：自家流 host = av01.media 系 + av01-hls Worker ----

function av1_av01IsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    return h === "av01-hls.li768435813.workers.dev" || h === "av01.media" || h.endsWith(".av01.media") || h === "av01.tv" || h.endsWith(".av01.tv");
  } catch (e) { return false; }
}

function av1_av01RawOf(params) {
  try {
    var p = params || {};
    var r = (typeof p === "string") ? p : (p.link || p.url || p.id || "");
    if (!r && p.item) r = p.item.link || p.item.id || "";
    return String(r || "");
  } catch (e) { return ""; }
}

function av1_av01IsBareForeign(params) {
  var u = av1_av01RawOf(params);
  return /^https?:\/\//i.test(u) && /\.m3u8(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !av1_av01IsOwnStreamHost(u);
}

async function av1_loadResourceInner(params) {
  if (!av1_av01IsBareForeign(params)) {
    try {
      var orig = await av1_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：原逻辑回空时，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = av1_codeFromParams(params);
    if (!code) return [];
    var hits = await av1_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = av1_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) {
      // AV01 搜索卡标题常无番号（中文标题）：取首命中详情核对番号在详情文本里才认
      var firstLk = "";
      for (var h2 = 0; h2 < (hits || []).length; h2++) {
        var it2 = hits[h2] || {};
        if (it2.id === "err" || it2.id === "empty" || it2.id === "tip") continue;
        firstLk = String(it2.link || it2.id || "");
        if (firstLk) break;
      }
      if (firstLk) {
        try {
          var dd0 = await av1_loadDetail(firstLk);
          var dtext = String((dd0 && (dd0.title || "")) + " " + (dd0 && (dd0.description || "")));
          if (dtext.toLowerCase().replace(/[-_]/g, "").indexOf(normCode) >= 0 || (dd0 && dd0.episodeItems && dd0.episodeItems.length && (hits || []).length <= 2)) target = firstLk;
        } catch (e0) {}
      }
      if (!target) return [];
    }
    var dd = await av1_loadDetail(target);
    var rows = av1_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return av1_avdbTierOf(b.name) - av1_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function av1_loadResource(params) {
  var rows = await av1_loadResourceInner(params);
  if (rows && rows.length) return rows;
  try {
    if (av1_av01IsBareForeign(params)) {
      var o = await av1_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function av1_loadResourceOrig(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = av1_t(params.link || params.url || params.id || "");
  if (!raw && params.item) raw = av1_t(params.item.link || params.item.id || "");
  if (!raw) return [];
  // 直链 m3u8（已签名的变体地址）
  if (/\.m3u8(\?|#|$)/i.test(raw) && raw.indexOf("@@") < 0) {
    return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": av1_UA, "Referer": av1_SITE + "/" } }];
  }
  var m = raw.match(/@@AV01:(\d+):(.+)$/);
  if (!m) {
    // 兜底：详情地址 -> 取详情首档
    try {
      var det = await av1_loadDetail(raw);
      var eps = det && det.episodeItems;
      if (eps && eps.length) {
        return await av1_loadResource({ link: eps[0].id });
      }
    } catch (e) { /* fall through */ }
    return [];
  }
  var vid = m[1];
  var label = m[2].replace(/·直连$/, "").replace(/·中转$/, "");
  var tierParam = label === "原画" ? "原画" : (label.replace(/p$/i, "") || label);
  var rows = [];
  try {
    var want = label === "原画" ? 0 : (parseInt(label.replace("p", ""), 10) || 0);
    var cdn = null;
    try { cdn = await av1_getCdnToken(vid); } catch (e2) { cdn = null; }
    if (cdn && cdn.token) {
      var master = await av1_getText(av1_API + "/videos/" + vid + "/manifest/master.m3u8");
      var uri = av1_findTier(master, want);
      if (!cdn.hot && want > 720) {
        var lower = av1_findTier(master, 720);
        if (lower) uri = lower;
      }
      if (uri) {
        var signed = av1_signVariantUrl(vid, uri, cdn.token);
        await av1_primeVariant(signed);
        rows.push({ name: label + "·直连", url: signed, playerType: "system", customHeaders: { "User-Agent": av1_UA, "Referer": av1_SITE + "/" } });
      }
    }
  } catch (e) { /* 直连行失败不影响中转行 */ }
  var cdnTok = "";
  try { var cdn2 = await av1_getCdnToken(vid); if (cdn2 && cdn2.token) cdnTok = cdn2.token; } catch (e3) {}
  if (cdnTok) rows.push({ name: label + "·中转", url: av1_workerUrl(vid, tierParam, cdnTok), playerType: "system" });
  return rows;
}


var hjv_HOST = "https://hornyjav.com";

var hjv_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

var hjv_XOR_KEY = "KmzWa8awaallakclnu";

var hjv_B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
// 已部署的 sextb-hls Worker v2（用户自有 Cloudflare Worker，2026-11-07 20:13 已部署 v2 (ts-fix)；
// 通用 /p?u=<播单>&e=<嵌页> 改写 + /s 回传分片并剥 PNG 头、强制 video/MP2T）。本模块只复用它已有的
// /p、/s 路由，不改 Worker、不新建 Worker。留空则退回裸 master（1.1.0 旧行为）。

var hjv_HLS_WORKER = "https://sextb-hls.li768435813.workers.dev";


function hjv_t(v) {
  return String(v == null ? "" : v).trim();
}


function hjv_cleanText(s) {
  return hjv_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}


function hjv_firstMatch(text, re, idx) {
  var m = String(text || "").match(re);
  return m ? hjv_t(m[idx || 1] || "") : "";
}


function hjv_pageHeaders(referer) {
  return {
    "User-Agent": hjv_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || hjv_HOST + "/"
  };
}


async function hjv_getText(url, referer) {
  var res = await Widget.http.get(url, { headers: hjv_pageHeaders(referer), timeout: 25000 });
  var body = res && res.data != null ? String(res.data) : "";
  if (!body) throw new Error("空回应");
  return body;
}

// 纯字符串 base64 解码，返回 latin1 字符串（每个字符即一个字节）

function hjv_b64ToLatin1(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+\/=]/g, "");
  while (s.length % 4) s += "=";
  var out = "";
  for (var i = 0; i < s.length; i += 4) {
    var c0 = hjv_B64_ALPHABET.indexOf(s.charAt(i));
    var c1 = hjv_B64_ALPHABET.indexOf(s.charAt(i + 1));
    var c2 = hjv_B64_ALPHABET.indexOf(s.charAt(i + 2));
    var c3 = hjv_B64_ALPHABET.indexOf(s.charAt(i + 3));
    if (c0 < 0 || c1 < 0) break;
    out += String.fromCharCode((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out += String.fromCharCode(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out += String.fromCharCode(((c2 & 3) << 6) | c3);
  }
  return out;
}

// 纯字符串 base64 编码（ASCII 输入），输出 url-safe 无填充，与 b64ToLatin1 互逆

function hjv_b64EncodeAscii(s) {
  s = String(s || "");
  var out = "";
  var i;
  for (i = 0; i < s.length; i += 3) {
    var b0 = s.charCodeAt(i) & 255;
    var b1 = i + 1 < s.length ? s.charCodeAt(i + 1) & 255 : 0;
    var b2 = i + 2 < s.length ? s.charCodeAt(i + 2) & 255 : 0;
    out += hjv_B64_ALPHABET.charAt(b0 >> 2);
    out += hjv_B64_ALPHABET.charAt(((b0 & 3) << 4) | (b1 >> 4));
    out += i + 1 < s.length ? hjv_B64_ALPHABET.charAt(((b1 & 15) << 2) | (b2 >> 6)) : "=";
    out += i + 2 < s.length ? hjv_B64_ALPHABET.charAt(b2 & 63) : "=";
  }
  return out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// 入参摊平：运行时可能把卡片/子项对象传给 loadDetail/loadResource，先取其
// link/id/url/href 字符串再解析（chaturbate 2.0.3 / 24jav 1.1.1 同款；
// 无此处理时 String(对象) 得 "[object Object]"，取页空回、App 报解析不到地址）。

function hjv_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "number") return String(x);
  if (typeof x === "object") {
    var keys = ["link", "id", "url", "href"];
    for (var i = 0; i < keys.length; i++) {
      var v = x[keys[i]];
      if (typeof v === "string" && v) return v;
    }
  }
  return "";
}

// 无 URL 对象时的相对地址解析（纯字符串）

function hjv_resolveUrl(base, rel) {
  rel = hjv_t(rel);
  if (!rel) return "";
  if (/^https?:\/\//i.test(rel)) return rel;
  var m = String(base || "").match(/^(https?:\/\/[^\/]+)(\/.*)?$/i);
  if (!m) return rel;
  if (rel.charAt(0) === "/") return m[1] + rel;
  var dir = (m[2] || "/").replace(/[^\/]*$/, "");
  return m[1] + dir + rel;
}

// master 清单正文取首个变体行（本站 master 单 720p 变体；无变体行时返回 master 本身）

function hjv_variantsOfMaster(masterText, masterUrl) {
  var out = [];
  var lines = String(masterText || "").split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var s = hjv_t(lines[i]);
    var rm = s.match(/RESOLUTION=\d+x(\d+)/);
    if (s.indexOf("#EXT-X-STREAM-INF") === 0 && rm) {
      var uri = "";
      for (var j = i + 1; j < lines.length; j++) {
        var u2 = hjv_t(lines[j]);
        if (u2 && u2.charAt(0) !== "#") { uri = u2; break; }
      }
      if (uri) out.push({ h: parseInt(rm[1], 10) || 0, url: hjv_resolveUrl(masterUrl, uri) });
    }
  }
  out.sort(function (a, b) { return b.h - a.h; });
  return out;
}


function hjv_variantOfMaster(masterText, masterUrl) {
  var vs = hjv_variantsOfMaster(masterText, masterUrl);
  if (vs.length) return vs[0].url;
  var lines = String(masterText || "").split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var s = hjv_t(lines[i]);
    if (s && s.charAt(0) !== "#") return hjv_resolveUrl(masterUrl, s);
  }
  return masterUrl;
}

// 播单改写：变体清单走 Worker /p（分片回指 /s，PNG 头剥掉、强制 video/MP2T）。
// 注意：只把变体（媒体清单）交给 /p；master 交给 /p 会把变体行指到 /s 原样回传，分片仍是裸 .image。

function hjv_wrapPlay(variant, embed) {
  if (!hjv_HLS_WORKER || !variant) return variant || "";
  return hjv_HLS_WORKER + "/p?u=" + encodeURIComponent(variant) + "&e=" + encodeURIComponent(embed || "");
}


function hjv_decodeToken(tok) {
  try {
    var rev = String(tok || "").split("").reverse().join("");
    var raw = hjv_b64ToLatin1(rev);
    if (!raw) return "";
    var out = "";
    for (var i = 0; i < raw.length; i++) {
      out += String.fromCharCode(raw.charCodeAt(i) ^ hjv_XOR_KEY.charCodeAt(i % hjv_XOR_KEY.length));
    }
    return out;
  } catch (e) {
    return "";
  }
}


function hjv_jsUnescapeSingle(s) {
  return s.replace(/\\(.)/g, function (m, c) {
    if (c === "n") return "\n";
    if (c === "r") return "\r";
    if (c === "t") return "\t";
    return c;
  });
}

// Dean Edwards 打包解包（纯字符串操作，与猫源同款，不做代码求值）

function hjv_unpackDeanEdwards(html) {
  var m = String(html || "").match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return "";
  var p = hjv_jsUnescapeSingle(m[1]);
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = hjv_jsUnescapeSingle(m[4]).split("|");
  function enc(n) {
    return (n < a ? "" : enc(Math.floor(n / a))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36));
  }
  var i = c;
  while (i--) {
    if (k[i]) {
      (function (word, token) {
        p = p.replace(new RegExp("\\b" + token + "\\b", "g"), function () { return word; });
      })(k[i], enc(i));
    }
  }
  return p;
}


function hjv_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<article[^>]*class="[^"]*loop-video[^"]*"[^>]*>([\s\S]{0,6000}?)<\/article>/gi;
  var m;
  while ((m = re.exec(html))) {
    var blk = m[1];
    var lm = blk.match(/<a[^>]*href="(https:\/\/hornyjav\.com\/[^"]+\/)"[^>]*>/i);
    if (!lm) continue;
    var href = lm[1];
    if (seen[href]) continue;
    seen[href] = 1;
    var clean = blk.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    var pic = "";
    var im = clean.match(/<img[^>]*>/i);
    if (im) {
      var sm = im[0].match(/(?:data-src|data-original|src)\s*=\s*"([^"]+)"/i);
      if (sm && /^https?:\/\//i.test(sm[1]) && sm[1].indexOf("data:image") !== 0) pic = sm[1];
    }
    var title = "";
    var tm = clean.match(/<a[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]{0,300}?)<\/a>/i)
      || clean.match(/title="([^"]+)"/i);
    if (tm) title = hjv_cleanText(tm[1]);
    if (!title) {
      var hm = clean.match(/<h[23][^>]*>([\s\S]{0,300}?)<\/h[23]>/i);
      if (hm) title = hjv_cleanText(hm[1]);
    }
    if (!title || title.length < 2) continue;
    var remarks = "";
    var dm = clean.match(/(\d+:\d+(?::\d+)?)/);
    if (dm) remarks = dm[1];
    items.push({
      id: href,
      type: "url",
      title: title,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: href,
      description: remarks,
      mediaType: "movie"
    });
    if (items.length >= 60) break;
  }
  return items;
}


function hjv_listOrMsg(html, url) {
  if (!html) return [{ id: "empty", type: "url", title: "空页面" }];
  var list = hjv_parseCards(html);
  return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + url }];
}


function hjv_listUrl(cat, page) {
  page = Math.max(1, parseInt(page, 10) || 1);
  cat = hjv_t(cat) || "/category/censored/";
  var base = (hjv_HOST + "/" + cat.replace(/^\/+/, "")).replace(/\/+$/, "");
  return page === 1 ? base + "/" : base + "/page/" + page + "/";
}


function hjv_slugifyName(nm) {
  return String(nm || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}


function hjv_taxPathFromInput(v) {
  var s = String(v || "");
  if (!s) return "";
  var m = s.match(/\/(actor|actress|tag|category|studios?)\/([^/?#]+)/i);
  if (m) return m[1].toLowerCase() + "/" + m[2] + "/";
  if (s.indexOf("actor:") === 0) return "actor/" + hjv_slugifyName(s.slice(6)) + "/";
  if (s.indexOf("tag:") === 0) return "tag/" + hjv_slugifyName(s.slice(4)) + "/";
  return "";
}


async function hjv_loadList(params) {
  params = params || {};
  var page = parseInt(params.page, 10) || 1;
  var cat = String(params.path || params.cat || "/category/censored/");
  if (!params.path && !params.cat) {
    var taxIn = params.peopleId || params.genreId || params.url || params.link || params.id || params.title || params.name || "";
    var tp = hjv_taxPathFromInput(taxIn);
    if (tp) cat = tp;
    else if (taxIn && String(taxIn).indexOf("/") < 0) return hjv_search({ keyword: String(taxIn), page: page });
  }
  var url = hjv_listUrl(cat, page);
  try {
    var html = await hjv_getText(url, hjv_HOST + "/");
    return hjv_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


function hjv_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function hjv_search(params) {
  params = params || {};
  var wd = hjv_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  var url = hjv_HOST + "/?s=" + encodeURIComponent(wd) + (page > 1 ? "&paged=" + page : "");
  try {
    var html = await hjv_getText(url, hjv_HOST + "/");
    return hjv_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


async function hjv_resolveVideplay(embedUrl, durl) {
  var html = "";
  try { html = await hjv_getText(embedUrl, durl); } catch (e) { return ""; }
  if (!html) return "";
  var hay = (hjv_unpackDeanEdwards(html) || html).replace(/\\\//g, "/");
  // 2026-11-07：取“*.m3u8/<token>”全段（任意域名/路径，含 /ved/ 与
  // f4-master 变体）；token 段不可丢，丢了就是 404。无 token 段的裸
  // 清单只作次选。token 段字符类排除反斜杠，避免把尾部 \" 的反斜杠吞进 URL。
  var m = hay.match(/https?:\/\/[^\s"'<>\\]*\.m3u8\/[^\s"'<>\\]+/i);
  if (m) return m[0];
  var m2 = hay.match(/https?:\/\/[^\s"'<>\\]+\.m3u8(?:\?[^\s"'<>\\]*)?/i);
  return m2 ? m2[0] : "";
}

// 详情解析共用：取详情页，解 4 条服务器 token，4 条嵌页并行解 master。
// 返回 { title, cover, lines: [{ idx, embed, master }] }（lines 按 token 原序）。

async function hjv_resolveLines(durl) {
  var html = "";
  try { html = await hjv_getText(durl, hjv_HOST + "/"); } catch (e) { html = ""; }
  var title = hjv_cleanText(hjv_firstMatch(html, /<h1[^>]*>([\s\S]{0,400}?)<\/h1>/i))
    || hjv_firstMatch(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || "HornyJav";
  var cover = hjv_firstMatch(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  var embeds = [];
  var bm = html.replace(/&quot;/g, '"').match(/data-server-urls="\[([^\]]*)\]"/i);
  if (bm) {
    var tokens = [];
    try { tokens = JSON.parse("[" + bm[1] + "]"); } catch (e) { tokens = []; }
    for (var i = 0; i < tokens.length; i++) {
      var embed = hjv_decodeToken(tokens[i]);
      if (embed && embed.indexOf("https://") === 0) embeds.push({ idx: i + 1, embed: embed });
    }
  }
  // 4 条嵌页并行解（串行实测每条 2–10 秒）；线名按 token 原序
  var masters = await Promise.all(embeds.map(function (e) {
    return hjv_resolveVideplay(e.embed, durl).catch(function () { return ""; });
  }));
  var rawLines = [];
  for (var k = 0; k < embeds.length; k++) {
    if (masters[k]) rawLines.push({ idx: embeds[k].idx, embed: embeds[k].embed, master: masters[k] });
  }
  // master 逐条验活（与猫源同法，2026-11-07 probe15）：个别线 token 已死
  // （源站 502 或 200 空体），只留取到有效清单的线；并行验，清单须以 #EXTM3U 开头。
  // 验活时顺手取变体地址（master 单变体）：点播改走 Worker /p 时直接用变体，master 不再二次取回。
  var liveChecks = await Promise.all(rawLines.map(function (ln) {
    return hjv_getText(ln.master, ln.embed).then(function (txt) {
      if (txt && txt.indexOf("#EXTM3U") === 0) return { ok: true, variant: hjv_variantOfMaster(txt, ln.master), variants: hjv_variantsOfMaster(txt, ln.master) };
      return { ok: false, variant: "" };
    }).catch(function () { return { ok: false, variant: "" }; });
  }));
  var lines = [];
  for (var j = 0; j < rawLines.length; j++) {
    if (liveChecks[j].ok) lines.push({ idx: rawLines[j].idx, embed: rawLines[j].embed, master: rawLines[j].master, variant: liveChecks[j].variant || rawLines[j].master, variants: liveChecks[j].variants || [] });
  }
  return { title: title, cover: cover, lines: lines, html: html };
}

// 集令牌：hornyjav://play/<idx>/<b64url 变体>/<b64url 嵌页>/<encodeURIComponent(详情 URL)>
// 令牌里直接带已解好的变体：点播时只做一次变体验活即回行，不再重做全量解析（见文件头 1.1.1(b)）。

function hjv_lineToken(durl, idx, variant, embed) {
  return "hornyjav://play/" + idx + "/" + hjv_b64EncodeAscii(variant || "") + "/" + hjv_b64EncodeAscii(embed || "") + "/" + encodeURIComponent(durl);
}


function hjv_parsePlayToken(raw) {
  var m = String(raw || "").match(/^hornyjav:\/\/play\/(\d+)\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/(.+)$/);
  if (!m) return null;
  var durl = "";
  try { durl = decodeURIComponent(m[4]); } catch (e) { return null; }
  var variant = hjv_b64ToLatin1(m[2]);
  var embed = hjv_b64ToLatin1(m[3]);
  if (!variant || !embed || !durl) return null;
  return { idx: parseInt(m[1], 10) || 0, variant: variant, embed: embed, durl: durl };
}

// 旧版令牌 hornyjav://line/<idx>/<encodeURIComponent(详情 URL)>（1.1.0 遗留，仍认，走全量重解兜底）

function hjv_parseLineToken(raw) {
  var m = String(raw || "").match(/^hornyjav:\/\/line\/(\d+)\/(.+)$/);
  if (!m) return null;
  var durl = "";
  try { durl = decodeURIComponent(m[2]); } catch (e) { return null; }
  return { idx: parseInt(m[1], 10) || 0, durl: durl };
}


function hjv_rowsForLine(ln, durl) {
  var vs = (ln.variants || []).filter(function (v) { return v.h >= 720; });
  if (vs.length > 1) {
    return vs.map(function (v) { return hjv_streamRow("服务器" + ln.idx + " · " + v.h + "p", v.url, ln.master, ln.embed, durl); });
  }
  return [hjv_streamRow("服务器" + ln.idx, ln.variant, ln.master, ln.embed, durl)];
}


function hjv_streamRow(name, variant, master, embed, durl) {
  return {
    name: name,
    url: hjv_wrapPlay(variant || master, embed),
    playerType: "system",
    customHeaders: { "User-Agent": hjv_UA, "Referer": embed || durl }
  };
}


function hjv_sniffRow(durl) {
  return [{
    name: "网页嗅探",
    url: durl,
    playerType: "app",
    customHeaders: { "User-Agent": hjv_UA, "Referer": hjv_HOST + "/" },
    description: "服务器线未解出，交播放器 WebView 嗅探详情页。"
  }];
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 本站是 WordPress 站，演员/分类是 /category/、/tag/、/actor|actress|pornstar|model/ 下的
// 列表页。点按后走 loadList 取该演员/分类的全部影片（listUrl 按路径分页）。

var hjv_TAX_ACTRESS_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/performers?\/|\/models?\/|\/pornstars?\//i;

var hjv_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?)\//i;

var hjv_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(?:es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;


function hjv_taxAbs(href) {
  var u = String(href || "").split("#")[0];
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return hjv_HOST + u;
  return hjv_HOST + "/" + u;
}


function hjv_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(hjv_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || hjv_TAX_NAV_NAME_RE.test(name)) continue;
    if (/^more videos with/i.test(name)) continue;
    var abs = hjv_taxAbs(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(/\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/performers?\/|\/models?\/|\/pornstars?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\//i)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (hjv_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (hjv_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function hjv_taxonomyDetail(url, kind, name, works) {
  if (!Array.isArray(works)) works = [];
  var real = works.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
  return {
    id: url,
    type: "detail",
    mediaType: "movie",
    title: name || kind,
    link: url,
    description: kind + " · 共 " + real.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: real.length ? real : works
  };
}


async function hjv_loadDetail(link) {
  try {
    var url = hjv_unwrapLink(link);
    if (!url) url = String(link || "");
    var rawBare = url;
    if (!/^https?:\/\//i.test(url)) url = hjv_HOST + "/" + url.replace(/^\/+/, "");
    if (!url) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片（走 loadList 按路径分页）。
    if (hjv_TAX_ACTRESS_RE.test(url) || hjv_TAX_GENRE_RE.test(url)) {
      var taxPath = url.indexOf(hjv_HOST) === 0 ? url.slice(hjv_HOST.length).replace(/^\/+/, "") : url.replace(/^\/+/, "");
      var taxParts = taxPath.split("/").filter(function (p) { return !!p; });
      var taxSlug = "";
      try { taxSlug = decodeURIComponent((taxParts[taxParts.length - 1] || "").split("?")[0]); } catch (_) { taxSlug = (taxParts[taxParts.length - 1] || "").split("?")[0]; }
      var tWorks = await hjv_loadList({ path: taxPath, page: 1 });
      return hjv_taxonomyDetail(url, hjv_TAX_ACTRESS_RE.test(url) ? "演员" : "分类", taxSlug, tWorks);
    }
    if (rawBare && rawBare.indexOf("/") < 0 && rawBare.indexOf("?") < 0 && rawBare.indexOf("hornyjav.com") < 0) {
      var bSlug = hjv_slugifyName(rawBare);
      var bWorks = [];
      if (bSlug) bWorks = await hjv_loadList({ path: "actor/" + bSlug + "/", page: 1 });
      if (!Array.isArray(bWorks) || !bWorks.length || bWorks[0].id === "empty") {
        if (bSlug) bWorks = await hjv_loadList({ path: "tag/" + bSlug + "/", page: 1 });
      }
      if (!Array.isArray(bWorks) || !bWorks.length || bWorks[0].id === "empty") bWorks = await hjv_search({ keyword: rawBare, page: 1 });
      return hjv_taxonomyDetail(rawBare, "演员", rawBare, bWorks);
    }
    var rl = await hjv_resolveLines(url);
    var title = rl.title;
    var cover = rl.cover;
    var lines = rl.lines;
    if (!rl.html) {
      return { id: url, type: "url", title: title, link: url, description: "详情页未取到，请稍后重试" };
    }
    var episodes = [];
    var episodeItems = [];
    var i;
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var nm = "服务器" + ln.idx;
      var tok = hjv_lineToken(url, ln.idx, ln.variant, ln.embed);
      var playUrl = hjv_wrapPlay(ln.variant, ln.embed);
      episodes.push({ name: nm, id: tok, link: tok });
      episodeItems.push({
        id: tok,
        type: "url",
        title: title + " " + nm,
        name: nm,
        mediaType: "movie",
        posterPath: cover,
        seasonNumber: 1,
        seasonIndex: 1,
        episodeNumber: ln.idx,
        episode: ln.idx,
        link: tok,
        videoUrl: playUrl,
        playerType: "system",
        customHeaders: { "User-Agent": hjv_UA, "Referer": ln.embed }
      });
    }
    if (!lines.length) {
      episodes.push({ name: "网页嗅探·兜底", id: url, link: url });
      episodeItems.push({
        id: url,
        type: "url",
        title: title + " 网页嗅探",
        name: "网页嗅探·兜底",
        mediaType: "movie",
        posterPath: cover,
        seasonNumber: 1,
        seasonIndex: 1,
        episodeNumber: 1,
        episode: 1,
        link: url,
        videoUrl: "",
        customHeaders: { "User-Agent": hjv_UA, "Referer": url }
      });
    }
    var firstMaster = lines.length ? hjv_wrapPlay(lines[0].variant, lines[0].embed) : "";
    var firstEmbed = lines.length ? lines[0].embed : url;
    var ret = {
      id: url,
      type: "detail",
      title: title,
      name: title,
      link: url,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      description: lines.length ? ("共 " + lines.length + " 条服务器线（服务器选择，非清晰度档）；播放走 stream 模块，点播时按集令牌即时验活变体并走 Worker 改写出流。") : "服务器线未解出，可点网页嗅探兜底集.",
      videoUrl: firstMaster,
      playerType: "system",
      customHeaders: { "User-Agent": hjv_UA, "Referer": firstEmbed },
      episodes: episodes,
      episodeItems: episodeItems,
      childItems: episodeItems,
      seasons: [{ seasonNumber: 1, name: "服务器线路", title: "服务器线路", episodeItems: episodeItems }]
    };
    // AVDB 样式：详情页演员/分类建成 peoples / genreItems（点按出对应全部内容）。
    var tax = hjv_extractTaxonomyFromHtml(rl.html || "");
    if (tax.peoples.length) ret.peoples = tax.peoples;
    if (tax.genreItems.length) ret.genreItems = tax.genreItems;
    return ret;
  } catch (e) {
    return { id: (typeof url !== "undefined" && url) ? url : "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// stream 模块入口：集令牌 / master 直链 / 详情链接 → 即时出流
// 快路：新版集令牌自带已解好的变体，只做一次变体验活即回行；验活失败或旧版令牌才回退全量重解。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function hjv_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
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
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function hjv_avdbTierOf(name) {
  var hjv_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(hjv_t)) return 1;
  return 0;
}

function hjv_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = hjv_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof hjv_unwrapLink === "function") ? hjv_unwrapLink(params) : "";
    if (lk) {
      var c2 = hjv_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function hjv_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}
// ---- AVDB 外来流判定（补丁）：裸 m3u8/mp4 只有自家流 host 才算自家链接；
// AVDB 自带的外来流不算，先走回落现搜现解（无码优先），搜不到才最后透传。----

function hjv_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["sextb-hls.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["hornyjav.com"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function hjv_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !hjv_avdbIsOwnStreamHost(u);
}

function hjv_avdbRawLinkOf(params) {
  var v = params, depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return v;
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.link === "string" && v.link) return v.link;
    if (typeof v.videoUrl === "string" && v.videoUrl) return v.videoUrl;
    if (typeof v.id === "string" && v.id) return v.id;
    if (typeof v.url === "string" && v.url) return v.url;
    if (v.item) { v = v.item; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    return "";
  }
  return "";
}

function hjv_avdbIsOwnLink(raw) {
  if (hjv_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return hjv_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function hjv_loadResourceWrap(params) {
  var rawLink = hjv_avdbRawLinkOf(params);
  if (hjv_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await hjv_loadResourceOrig(params);
      orig = (orig || []).filter(function (r) { return r && /^https?:\/\//i.test(r.url || ""); });
      if (orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = hjv_codeFromParams(params);
    if (!code) return [];
    var hits = await hjv_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var _lk0 = String(it.link || it.id || "");
      var _tt0 = String(it.title || "");
      if (_lk0.indexOf("/empty") >= 0 || _tt0.indexOf("没有找到") >= 0 || _tt0.indexOf("没有相关") >= 0 || _tt0.toLowerCase().indexOf("not found") >= 0) continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = hjv_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) {
        if (/-rm|decensored|uncensored|leak/i.test(lk + " " + tt)) { target = lk; break; }
        if (!target) target = lk;
      }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var rows = [];
    try {
      var rr = await hjv_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await hjv_loadDetail(target);
        rows = hjv_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return hjv_avdbTierOf(b.name) - hjv_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function hjv_loadResource(params) {
  var rows = await hjv_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = hjv_avdbRawLinkOf(params);
    if (hjv_avdbIsBareForeignStream(rawLink)) {
      var o = await hjv_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function hjv_loadResourceOrig(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = hjv_unwrapLink(params.link || params.url || params.id || "");
  var itemVideo = "";
  if (params.item) {
    if (!raw) raw = hjv_unwrapLink(params.item.link || params.item.id || params.item.url || "");
    itemVideo = params.item.videoUrl || params.item.video_url || "";
    if (typeof itemVideo === "object") itemVideo = hjv_unwrapLink(itemVideo);
  }
  raw = String(raw || "");
  try {
    var ptok = hjv_parsePlayToken(raw);
    if (ptok && ptok.durl) {
      var liveTxt = "";
      try { liveTxt = await hjv_getText(ptok.variant, ptok.embed); } catch (e) { liveTxt = ""; }
      if (liveTxt && liveTxt.indexOf("#EXTM3U") === 0) {
        return [hjv_streamRow("服务器" + ptok.idx, ptok.variant, "", ptok.embed, ptok.durl)];
      }
      // 变体已死（token 轮换等）：回退全量重解
      var rl0 = await hjv_resolveLines(ptok.durl);
      var pick0 = null;
      var q;
      for (q = 0; q < rl0.lines.length; q++) {
        if (rl0.lines[q].idx === ptok.idx) { pick0 = rl0.lines[q]; break; }
      }
      if (!pick0 && rl0.lines.length) pick0 = rl0.lines[0];
      if (pick0) return hjv_rowsForLine(pick0, ptok.durl);
      return hjv_sniffRow(ptok.durl);
    }
    // 已包好的 Worker 播单直传（App 直接拿 episode videoUrl 当 link 时）：
    // 注意 /p 地址里含经编码的 ".m3u8" 字样，必须先认出、原样回行，不能再包一层。
    if (hjv_HLS_WORKER && raw.indexOf(hjv_HLS_WORKER) === 0) {
      return [{ name: "HornyJav", url: raw, playerType: "system", customHeaders: { "User-Agent": hjv_UA, "Referer": hjv_HOST + "/" } }];
    }
    // 详情已解好的 Worker 播单直传（App 交整集对象时）：同样一次验活即回行
    if (hjv_HLS_WORKER && itemVideo && itemVideo.indexOf(hjv_HLS_WORKER) === 0) {
      return [{ name: "HornyJav", url: itemVideo, playerType: "system", customHeaders: { "User-Agent": hjv_UA, "Referer": hjv_HOST + "/" } }];
    }
    var tok = hjv_parseLineToken(raw);
    if (tok && tok.durl) {
      var rl = await hjv_resolveLines(tok.durl);
      var lines = rl.lines;
      var pick = null;
      var i;
      for (i = 0; i < lines.length; i++) {
        if (lines[i].idx === tok.idx) { pick = lines[i]; break; }
      }
      if (!pick && lines.length) pick = lines[0];
      if (pick) return hjv_rowsForLine(pick, tok.durl);
      return hjv_sniffRow(tok.durl);
    }
    if (/\.m3u8/i.test(raw)) {
      // 裸 master/变体直链：取一次，分清主/媒体清单再包 Worker；取不到则原样回行（1.1.0 旧行为）
      try {
        var txt = await hjv_getText(raw, hjv_HOST + "/");
        if (txt && txt.indexOf("#EXTM3U") === 0) {
          if (txt.indexOf("#EXT-X-STREAM-INF") >= 0) {
            var v = hjv_variantOfMaster(txt, raw);
            return [hjv_streamRow("HornyJav", v, raw, hjv_HOST + "/", hjv_HOST + "/")];
          }
          return [{ name: "HornyJav", url: hjv_wrapPlay(raw, hjv_HOST + "/"), playerType: "system", customHeaders: { "User-Agent": hjv_UA, "Referer": hjv_HOST + "/" } }];
        }
      } catch (e) { /* 落空走旧行为 */ }
      return [{ name: "HornyJav", url: raw, playerType: "system", customHeaders: { "User-Agent": hjv_UA, "Referer": hjv_HOST + "/" } }];
    }
    // 裸番号不是详情 slug：回空让 wrap 层按番号现搜（防拼出 HOST/<番号> 假详情）
    var durl = /^https?:\/\//i.test(raw) ? raw : ((raw && raw === raw.toLowerCase() && /[a-z]/.test(raw)) ? hjv_HOST + "/" + raw.replace(/^\/+/, "") : "");
    if (!durl) return [];
    var rl2 = await hjv_resolveLines(durl);
    if (rl2.lines.length) {
      var best = rl2.lines[0];
      return hjv_rowsForLine(best, durl);
    }
    return hjv_sniffRow(durl);
  } catch (e) {
    return [];
  }
}


var jcc_HOST = 'https://javcc.me';

var jcc_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// 自家 javcc-hls Worker（2026-11-07 首版，须用户部署到自己的 Cloudflare 账号；
// 根路径应回 v1 (png-strip)）。播放只走 Worker，不再直连 videplay/tiktokcdn。

var jcc_WORKER = "https://javcc-hls.li768435813.workers.dev";

// ---------- 纯 JS 字节/编解码（替代蓝图里的运行环境编解码调用，REX 沙箱可用） ----------

var jcc_B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

var jcc_B64_REV = {};
for (var bi = 0; bi < jcc_B64_ALPHABET.length; bi++) jcc_B64_REV[jcc_B64_ALPHABET.charAt(bi)] = bi;


function jcc_utf8DecodeBytes(bytes) {
  var s = ""; var i = 0;
  while (i < bytes.length) {
    var b = bytes[i++];
    if (b < 0x80) s += String.fromCharCode(b);
    else if (b < 0xe0) s += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
    else if (b < 0xf0) s += String.fromCharCode(((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
    else {
      var cp = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
      cp -= 0x10000;
      s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return s;
}


function jcc_b64DecodeBytes(s) {
  var clean = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
  while (clean.length % 4) clean += "=";
  var out = [];
  for (var i = 0; i + 3 < clean.length; i += 4) {
    if (clean.charAt(i + 2) === "=") { var n1 = (jcc_B64_REV[clean.charAt(i)] << 18) | (jcc_B64_REV[clean.charAt(i + 1)] << 12); out.push((n1 >> 16) & 255); break; }
    if (clean.charAt(i + 3) === "=") { var n2 = (jcc_B64_REV[clean.charAt(i)] << 18) | (jcc_B64_REV[clean.charAt(i + 1)] << 12) | (jcc_B64_REV[clean.charAt(i + 2)] << 6); out.push((n2 >> 16) & 255, (n2 >> 8) & 255); break; }
    var n = (jcc_B64_REV[clean.charAt(i)] << 18) | (jcc_B64_REV[clean.charAt(i + 1)] << 12) | (jcc_B64_REV[clean.charAt(i + 2)] << 6) | jcc_B64_REV[clean.charAt(i + 3)];
    out.push((n >> 16) & 255, (n >> 8) & 255, n & 255);
  }
  return out;
}


async function jcc_getText(url, referer, timeoutMs) {
  try {
    var r = await Widget.http.get(url, { headers: { "User-Agent": jcc_UA, Referer: referer || jcc_HOST + "/" } });
    if (r.status && (r.status < 200 || r.status >= 300)) return "";
    return typeof r.data === "string" ? r.data : "";
  } catch (e) { return ""; }
}


function jcc_stripTags(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}


function jcc_b64Decode(s) {
  try { return jcc_utf8DecodeBytes(jcc_b64DecodeBytes(s)); } catch (e) { return ''; }
}

// 首页/分类/标签/搜索卡片：<article> 块（标题在 a 的 title 属性，封面在 img data-src）

function jcc_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<article[^>]*>([\s\S]*?)<\/article>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var blk = m[1];
    var lm = blk.match(/<a[^>]+href="https:\/\/javcc\.me\/([^"\/\?#]+)\/?"[^>]*title="([^"]*)"/i)
      || blk.match(/<a[^>]+href="https:\/\/javcc\.me\/([^"\/\?#]+)\/?"[^>]*>/i);
    if (!lm) continue;
    var slug = lm[1];
    if (seen[slug]) continue;
    seen[slug] = 1;
    var title = lm[2] ? jcc_stripTags(lm[2]) : '';
    if (!title) {
      var hm = blk.match(/<header[^>]*>([\s\S]{0,400}?)<\/header>/i);
      if (hm) title = jcc_stripTags(hm[1]);
    }
    if (!title || title.length < 2) continue;
    var pic = '';
    var im = blk.match(/<img[^>]+>/i);
    if (im) {
      var sm = im[0].match(/(?:data-src|data-original|src)\s*=\s*"([^"]+)"/i);
      if (sm && /^https?:\/\//i.test(sm[1]) && !/data:image/i.test(sm[1])) pic = sm[1];
    }
    var remarks = '';
    var dm = blk.match(/duration">[\s\S]{0,120}?(\d+:\d+(?::\d+)?)/i);
    if (dm) remarks = dm[1];
    items.push({ vod_id: slug, vod_name: title, vod_pic: pic, vod_remarks: remarks });
    if (items.length >= 60) break;
  }
  return items;
}

// 分类：前列为用户钦定的关键词类（全部对应站方原生标签页，真实可验证）；
// 短剧在本站无对应内容，不设。末尾为站方原生 3 分类 + 最新。

function jcc_extractEmbedUrl(html) {
  var bm = String(html || '').match(/data-rocketlazyloadscript='data:text\/javascript;base64,([^']+)'/);
  if (bm) {
    var js = jcc_b64Decode(bm[1]);
    var um = js.match(/defaultUrl\s*=\s*"([^"]+)"/);
    if (um && /^https?:\/\//i.test(um[1])) return um[1];
  }
  var vm = String(html || '').match(/https:\/\/[a-z0-9.\-]*videplay\.us\/v\/[A-Za-z0-9]+/i);
  if (vm) return vm[0];
  var fm = String(html || '').match(/<iframe[^>]+src="([^"]+)"/i);
  if (fm && /^https?:\/\//i.test(fm[1])) return fm[1];
  return '';
}

// master 清单按 RESOLUTION 分档；单档只出一线，多档各出一线（绝不编造）

function jcc_parseMasterVariants(text) {
  var out = [];
  var seen = {};
  var re = /#EXT-X-STREAM-INF:[^\n]*RESOLUTION=(\d+)x(\d+)[^\n]*\n([^\n#][^\n]*)/g;
  var m;
  while ((m = re.exec(text)) !== null) {
    var h = parseInt(m[2], 10);
    var url = m[3].trim();
    if (!url || seen[url]) continue;
    seen[url] = 1;
    var q = h >= 1080 ? '1080p' : h >= 720 ? '720p' : h >= 480 ? '480p' : h >= 360 ? '360p' : (h + 'p');
    out.push({ name: q, url });
  }
  out.sort(function (a, b) { return parseInt(b.name, 10) - parseInt(a.name, 10); });
  return out;
}

// 变体地址绝对化：Worker 已把变体改写为 /p/... 绝对路径时直接拼 Worker 根；
// http(s) 直链原样返回；其余相对路径拼 Worker 根。

function jcc_absVariantUrl(u, vurl) {
  var s = String(u || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return jcc_WORKER + s;
  return jcc_WORKER + "/" + s;
}

// ---------- REX 入口 ----------

function jcc_toCard(item) {
  var url = jcc_HOST + "/" + item.vod_id;
  var cover = item.vod_pic || "";
  return { id: url, type: "url", title: item.vod_name || item.vod_id, posterPath: cover, coverUrl: cover, backdropPath: cover, link: url, description: item.vod_remarks || "", mediaType: "movie" };
}

function jcc_toCards(list) {
  var out = [];
  for (var i = 0; i < (list || []).length; i++) { var c = jcc_toCard(list[i]); if (c.title) out.push(c); }
  return out;
}

function jcc_slugifyName(nm) {
  return String(nm || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}


function jcc_taxPathFromInput(v) {
  var s = String(v || "");
  if (!s) return "";
  var m = s.match(/\/(actor|actress|tag|category|studios?)\/([^/?#]+)/i);
  if (m) return m[1].toLowerCase() + "/" + m[2];
  if (s.indexOf("actor:") === 0) return "actor/" + jcc_slugifyName(s.slice(6));
  if (s.indexOf("tag:") === 0) return "tag/" + jcc_slugifyName(s.slice(4));
  return "";
}


async function jcc_loadList(params) {
  params = params || {};
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var tid = String(params.cat || params.path || params.tid || "latest");
  if (!params.cat && !params.path && !params.tid) {
    var taxIn = params.peopleId || params.genreId || params.url || params.link || params.id || params.title || params.name || "";
    var tp = jcc_taxPathFromInput(taxIn);
    if (tp) tid = tp;
    else if (taxIn && String(taxIn).indexOf("/") < 0) return jcc_search({ keyword: String(taxIn), page: page });
  }
  try {
    var base = tid === "latest" ? jcc_HOST : jcc_HOST + "/" + tid.replace(/^\/+/, "").replace(/\/+$/, "");
    var url = page === 1 ? (base + "/") : (base + "/page/" + page + "/");
    var html = await jcc_getText(url, jcc_HOST + "/");
    var list = jcc_parseCards(html);
    if (page > 1 && !list.length) {
      var alt = tid === "latest" ? jcc_HOST + "/?paged=" + page : base + "/?paged=" + page;
      html = await jcc_getText(alt, jcc_HOST + "/");
      list = jcc_parseCards(html);
    }
    var cards = jcc_toCards(list);
    return cards.length ? cards : [{ id: "empty", type: "url", title: "没有找到相关内容" }];
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 60), description: String((e && e.message) || e) }];
  }
}

function jcc_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) if (params[keys[i]]) return String(params[keys[i]]).trim();
  return "";
}

async function jcc_search(params) {
  params = params || {};
  var wd = jcc_pickKeyword(params);
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  try {
    var url = page === 1 ? jcc_HOST + "/?s=" + encodeURIComponent(wd) : jcc_HOST + "/page/" + page + "/?s=" + encodeURIComponent(wd);
    var html = await jcc_getText(url, jcc_HOST + "/");
    var cards = jcc_toCards(jcc_parseCards(html));
    return cards.length ? cards : [{ id: "empty", type: "url", title: "没有找到相关内容" }];
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 60), description: String((e && e.message) || e) }];
  }
}
// ---------- 详情 / 点播 ----------


function jcc_workerVUrl(embedUrl, durl) {
  return jcc_WORKER + "/v?u=" + encodeURIComponent(embedUrl) + "&r=" + encodeURIComponent(durl);
}

// 嗅探兜底行：交播放器 WebView 嗅探详情页（与蜘蛛 parse:1 兜底同义）

function jcc_sniffRow(durl) {
  return [{
    name: "网页嗅探",
    url: durl,
    playerType: "app",
    customHeaders: { "User-Agent": jcc_UA, "Referer": jcc_HOST + "/" },
    description: "Worker 未解出，交播放器 WebView 嗅探详情页。"
  }];
}

// 入参摊平：运行时可能把卡片/子项对象传给 loadDetail，先取其 link/id/url（24jav 1.1.1 /
// chaturbate 2.0.3 同款；旧版无此处理，对象入参会被 String 成 "[object Object]"）。

function jcc_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}


function jcc_utf8EncodeBytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      var c2 = str.charCodeAt(i + 1);
      var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      i++;
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}


function jcc_hexDecodeBytes(hex) {
  var out = [];
  var h = String(hex || "");
  for (var i = 0; i + 1 < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}

// ---------- 纯字符串 Dean Edwards packer 解包（Worker 禁 eval/new Function） ----------

function jcc_md5Bytes(input) {
  var msg = Array.prototype.slice.call(input || []);
  var len = msg.length;
  var bitLen = len * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  var lo = bitLen >>> 0; var hi = Math.floor(bitLen / 4294967296) >>> 0;
  msg.push(lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, (lo >>> 24) & 255);
  msg.push(hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
  var a0 = 0x67452301; var b0 = 0xefcdab89; var c0 = 0x98badcfe; var d0 = 0x10325476;
  var S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  var K = [];
  for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  for (var off = 0; off < msg.length; off += 64) {
    var M = [];
    for (var j = 0; j < 16; j++) M[j] = msg[off + j * 4] | (msg[off + j * 4 + 1] << 8) | (msg[off + j * 4 + 2] << 16) | (msg[off + j * 4 + 3] << 24);
    var A = a0; var B = b0; var C = c0; var D = d0;
    for (var r = 0; r < 64; r++) {
      var F; var g;
      if (r < 16) { F = (B & C) | (~B & D); g = r; }
      else if (r < 32) { F = (D & B) | (~D & C); g = (5 * r + 1) % 16; }
      else if (r < 48) { F = B ^ C ^ D; g = (3 * r + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * r) % 16; }
      var tmp = D; D = C; C = B;
      var sum = (A + F + K[r] + M[g]) | 0;
      B = (B + ((sum << S[r]) | (sum >>> (32 - S[r])))) | 0;
      A = tmp;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  var out = [];
  var xs = [a0, b0, c0, d0];
  for (var xi = 0; xi < 4; xi++) { var x = xs[xi]; for (var bi2 = 0; bi2 < 4; bi2++) out.push((x >>> (bi2 * 8)) & 255); }
  return out;
}


var jcc_AES256 = (function () {
  function xt(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; }
  function mul(a, b) { var r = 0; while (b) { if (b & 1) r ^= a; a = xt(a); b >>= 1; } return r & 0xff; }
  var SBOX = []; var INV = [];
  for (var a = 0; a < 256; a++) {
    var inv = 0;
    if (a) { for (var b = 1; b < 256; b++) { if (mul(a, b) === 1) { inv = b; break; } } }
    var x = inv;
    var s = x ^ ((x << 1 | x >> 7) & 255) ^ ((x << 2 | x >> 6) & 255) ^ ((x << 3 | x >> 5) & 255) ^ ((x << 4 | x >> 4) & 255) ^ 0x63;
    SBOX[a] = s & 0xff;
  }
  for (var i = 0; i < 256; i++) INV[SBOX[i]] = i;
  function expandKey256(key) {
    var Nk = 8; var Nr = 14;
    var w = [];
    for (var i = 0; i < Nk; i++) w[i] = (key[i * 4] << 24) | (key[i * 4 + 1] << 16) | (key[i * 4 + 2] << 8) | key[i * 4 + 3];
    var rcon = 1;
    for (var ii = Nk; ii < 4 * (Nr + 1); ii++) {
      var tt = w[ii - 1];
      if (ii % Nk === 0) {
        tt = ((tt << 8) | (tt >>> 24)) >>> 0;
        tt = ((SBOX[(tt >>> 24) & 255] << 24) | (SBOX[(tt >>> 16) & 255] << 16) | (SBOX[(tt >>> 8) & 255] << 8) | SBOX[tt & 255]) >>> 0;
        tt = (tt ^ (rcon << 24)) >>> 0;
        rcon = xt(rcon);
      } else if (ii % Nk === 4) {
        tt = ((SBOX[(tt >>> 24) & 255] << 24) | (SBOX[(tt >>> 16) & 255] << 16) | (SBOX[(tt >>> 8) & 255] << 8) | SBOX[tt & 255]) >>> 0;
      }
      w[ii] = (w[ii - Nk] ^ tt) >>> 0;
    }
    return w;
  }
  function invShift(st) {
    var cols = [];
    for (var c = 0; c < 4; c++) cols[c] = [(st[c] >>> 24) & 255, (st[c] >>> 16) & 255, (st[c] >>> 8) & 255, st[c] & 255];
    var rows = [[], [], [], []];
    for (var cc = 0; cc < 4; cc++) for (var rr = 0; rr < 4; rr++) rows[rr][cc] = cols[cc][rr];
    for (var r2 = 0; r2 < 4; r2++) { var t2 = rows[r2].slice(); for (var c2 = 0; c2 < 4; c2++) rows[r2][(c2 + r2) % 4] = t2[c2]; }
    for (var c3 = 0; c3 < 4; c3++) for (var r3 = 0; r3 < 4; r3++) cols[c3][r3] = rows[r3][c3];
    var out = [];
    for (var c4 = 0; c4 < 4; c4++) out[c4] = ((cols[c4][0] << 24) | (cols[c4][1] << 16) | (cols[c4][2] << 8) | cols[c4][3]) >>> 0;
    return out;
  }
  function invSub(st) {
    var out = [];
    for (var c = 0; c < 4; c++) out[c] = ((INV[(st[c] >>> 24) & 255] << 24) | (INV[(st[c] >>> 16) & 255] << 16) | (INV[(st[c] >>> 8) & 255] << 8) | INV[st[c] & 255]) >>> 0;
    return out;
  }
  function invMix(st) {
    var out = [];
    for (var c = 0; c < 4; c++) {
      var b0 = (st[c] >>> 24) & 255; var b1 = (st[c] >>> 16) & 255; var b2 = (st[c] >>> 8) & 255; var b3 = st[c] & 255;
      out[c] = ((mul(b0, 14) ^ mul(b1, 11) ^ mul(b2, 13) ^ mul(b3, 9)) << 24 |
        (mul(b0, 9) ^ mul(b1, 14) ^ mul(b2, 11) ^ mul(b3, 13)) << 16 |
        (mul(b0, 13) ^ mul(b1, 9) ^ mul(b2, 14) ^ mul(b3, 11)) << 8 |
        (mul(b0, 11) ^ mul(b1, 13) ^ mul(b2, 9) ^ mul(b3, 14))) >>> 0;
    }
    return out;
  }
  function decBlock(w, s, Nr) {
    var st = [];
    for (var i = 0; i < 4; i++) st[i] = s[i] >>> 0;
    for (var round = Nr; round >= 1; round--) {
      for (var k = 0; k < 4; k++) st[k] = (st[k] ^ w[round * 4 + k]) >>> 0;
      if (round !== Nr) st = invMix(st);
      st = invShift(st);
      st = invSub(st);
    }
    for (var k2 = 0; k2 < 4; k2++) st[k2] = (st[k2] ^ w[k2]) >>> 0;
    return st;
  }
  function cbcDecrypt(keyBytes, ivBytes, dataBytes) {
    var w = expandKey256(keyBytes);
    var iv = [];
    for (var i = 0; i < 4; i++) iv[i] = ((ivBytes[i * 4] << 24) | (ivBytes[i * 4 + 1] << 16) | (ivBytes[i * 4 + 2] << 8) | ivBytes[i * 4 + 3]) >>> 0;
    var out = []; var prev = iv;
    for (var off = 0; off < dataBytes.length; off += 16) {
      var blk = [];
      for (var j = 0; j < 4; j++) blk[j] = ((dataBytes[off + j * 4] << 24) | (dataBytes[off + j * 4 + 1] << 16) | (dataBytes[off + j * 4 + 2] << 8) | dataBytes[off + j * 4 + 3]) >>> 0;
      var res = decBlock(w, blk, 14);
      res = [(res[0] ^ prev[0]) >>> 0, (res[1] ^ prev[1]) >>> 0, (res[2] ^ prev[2]) >>> 0, (res[3] ^ prev[3]) >>> 0];
      for (var j2 = 0; j2 < 4; j2++) out.push((res[j2] >>> 24) & 255, (res[j2] >>> 16) & 255, (res[j2] >>> 8) & 255, res[j2] & 255);
      prev = blk;
    }
    return out;
  }
  return { cbcDecrypt: cbcDecrypt };
})();


function jcc_evpBytesToKey(password, salt, total) {
  var pw = jcc_utf8EncodeBytes(String(password || ''));
  var sl = Array.prototype.slice.call(salt || []);
  var out = []; var prev = [];
  while (out.length < total) {
    prev = jcc_md5Bytes(prev.concat(pw, sl));
    out = out.concat(prev);
  }
  return out.slice(0, total);
}

// ply 等价：pox/dp -> 真实 master 清单地址；失败返回 ''（绝不输出半截地址）

function jcc_decryptVideplayDp(pox, dp) {
  try {
    var parts = String(pox || '').split('+');
    if (parts.length < 3) return '';
    var pass = parts[1].slice(1);
    if (!pass) return '';
    var json = JSON.parse(jcc_utf8DecodeBytes(jcc_b64DecodeBytes(String(dp || ''))));
    if (!json || !json.ct || !json.s) return '';
    var ct = jcc_b64DecodeBytes(json.ct);
    var salt = jcc_hexDecodeBytes(json.s);
    if (!ct.length || ct.length % 16 !== 0 || salt.length !== 8) return '';
    var dk = jcc_evpBytesToKey(pass, salt, 48);
    var plain = jcc_AES256.cbcDecrypt(dk.slice(0, 32), dk.slice(32, 48), ct);
    var pad = plain[plain.length - 1];
    var cut = (pad >= 1 && pad <= 16) ? plain.slice(0, plain.length - pad) : plain;
    var text = jcc_utf8DecodeBytes(cut);
    var url = text;
    if (text.charAt(0) === '"') {
      try { url = JSON.parse(text); } catch (e) { url = text.replace(/^"|"$/g, '').replace(/\\\//g, '/'); }
    } else url = text.replace(/\\\//g, '/');
    if (!/^https?:\/\/[^"'\\\s<>]+\/v-master\.m3u8\/[A-Za-z0-9_\-\.%=]+/i.test(url)) return '';
    return url;
  } catch (e) { return ''; }
}

// 解包文本里直接给出的带 token master（/o/ 或 /ved/，含 dual 宿主）；没有返回 ''

function jcc_masterFromUnpacked(text) {
  var m = String(text || '').match(/https:\/\/(?:api\.videplay\.us\/(?:o|ved)|dual\.streamhx\.win\/o)\/v-master\.m3u8\/[A-Za-z0-9_\-\.%=]+/i);
  return m ? m[0] : '';
}


async function jcc_resolveVideplayLocal(embedUrl, durl) {
  try {
    var page = await jcc_getText(embedUrl, durl);
    if (!page) return [];
    var master = "";
    var px = page.match(/(?:let|var)\s+pox\s*=\s*'([^']+)'/);
    var dp = page.match(/(?:let|var)\s+dp\s*=\s*'([^']+)'/);
    if (px && dp) master = jcc_decryptVideplayDp(px[1], dp[1]);
    if (!master) master = jcc_masterFromUnpacked(page);
    if (!master) return [];
    var pl = await jcc_getText(master, embedUrl);
    if (!pl || pl.indexOf("#EXTM3U") < 0) return [];
    var variants = jcc_parseMasterVariants(pl);
    var rows = [];
    for (var i = 0; i < variants.length; i++) {
      var abs = jcc_absVariantUrl(variants[i].url, master);
      if (abs) rows.push({ name: variants[i].name, url: abs });
    }
    if (!rows.length && pl.indexOf("#EXTINF") >= 0) rows.push({ name: "正片", url: master });
    return rows;
  } catch (e) { return []; }
}

// loadDetail 只取详情页、不逐线解析：取标题/封面/embed 地址，出一集“正片”
// 与一集嗅探兜底；点集时 stream 模块 loadResource 按清晰度现解。详情页本身
// 站方就慢（实测 3~19 秒），只取一次、不再串行跟 embed/master。
// 集 token 形如 <embed>@@<durl>（embed 地址不含 "@@"，可安全切分）。


function jcc_taxAbs(u) {
  var s = String(u || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return jcc_HOST + s;
  return jcc_HOST + "/" + s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 或 search 取该分类的全部影片）。

var jcc_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jcc_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

var jcc_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

var jcc_TAX_AFTER_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/pornstars?\/|\/performers?\/|\/models?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\/|\/studios?\/|\/directors?\/|\/codes?\//i;


function jcc_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jcc_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jcc_TAX_NAV_NAME_RE.test(name)) continue;
    if (/^more videos with/i.test(name)) continue;
    var abs = jcc_taxAbs(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(jcc_TAX_AFTER_RE)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jcc_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jcc_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function jcc_taxPathOf(url) {
  var s = String(url || "").replace(/^https?:\/\/[^/]+/i, "").split("?")[0].split("#")[0].replace(/^\/+|\/+$/g, "");
  return s;
}


function jcc_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}


async function jcc_loadDetail(link) {
    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = jcc_unwrapLink(link);
      if (taxUrl && (jcc_TAX_ACTRESS_RE.test(taxUrl) || jcc_TAX_GENRE_RE.test(taxUrl))) {
        var taxIsActress = jcc_TAX_ACTRESS_RE.test(taxUrl);
        var taxName = jcc_taxNameOf(taxUrl);
        var taxWorks = await jcc_loadList({ path: jcc_taxPathOf(taxUrl), page: 1 });
        if (!Array.isArray(taxWorks)) taxWorks = [];
        var taxReal = taxWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return {
          id: taxUrl,
          type: "detail",
          mediaType: "movie",
          title: taxName || (taxIsActress ? "演员" : "分类"),
          link: taxUrl,
          description: (taxIsActress ? "演员" : "分类") + " · 共 " + taxReal.length + " 部作品",
          videoUrl: "",
          childItems: [],
          relatedItems: taxReal.length ? taxReal : taxWorks
        };
      }
    } catch (eTax) {}

  var rawBare = jcc_unwrapLink(link);
  if (rawBare && rawBare.indexOf("/") < 0 && rawBare.indexOf(":") < 0 && !/-\d/.test(rawBare)) {
    var bSlug = jcc_slugifyName(rawBare);
    var bWorks = [];
    if (bSlug) bWorks = await jcc_loadList({ path: "actor/" + bSlug, page: 1 });
    if (!Array.isArray(bWorks) || !bWorks.length || bWorks[0].id === "empty") {
      if (bSlug) bWorks = await jcc_loadList({ path: "tag/" + bSlug, page: 1 });
    }
    if (!Array.isArray(bWorks) || !bWorks.length || bWorks[0].id === "empty") bWorks = await jcc_search({ keyword: rawBare, page: 1 });
    return {
      id: rawBare, type: "detail", mediaType: "movie", title: rawBare, link: rawBare,
      description: "演员 · 共 " + bWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "empty"; }).length + " 部作品",
      videoUrl: "", childItems: [], relatedItems: bWorks
    };
  }

  var raw = jcc_unwrapLink(link);
  try {
    var durl = /^https?:\/\//i.test(raw) ? raw : jcc_HOST + "/" + raw.replace(/^\/+/, "");
    var slug = durl.replace(/^https:\/\/javcc\.me\//, "").replace(/\/+$/, "");
    var html = await jcc_getText(durl, jcc_HOST + "/");
    if (!html) return { id: raw, type: "url", title: "请求错误", description: "详情页取不到" };
    var title = "";
    var ogt = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    if (ogt) title = jcc_stripTags(ogt[1]);
    if (!title) { var tm = html.match(/<title>([\s\S]{0,400}?)<\/title>/i); if (tm) title = jcc_stripTags(tm[1]).replace(/\s*-\s*JAVCC\.ME\s*$/i, ""); }
    if (!title) title = slug;
    var pic = "";
    var ogi = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    if (ogi) pic = ogi[1];
    var embedUrl = jcc_extractEmbedUrl(html);
    if (!embedUrl) return { id: raw, type: "url", title: title, description: "未找到播放地址" };
    var token = embedUrl + "@@" + durl;
    // v1.0.3：详情现解 Worker /v 回的 master（与 loadResource 同一套 parseMasterVariants），
    // 按实测变体出集，每集 videoUrl 为变体绝对地址；单档 master（只有 EXTINF）出一集正片，
    // videoUrl 即 Worker /v 地址本身；Worker 未解出时只留 REX episodes 的正片 + 嗅探 token，
    // 不造 seasons（无可播地址不假装有集）。
    var vurl = jcc_workerVUrl(embedUrl, durl);
    var localRows = await jcc_resolveVideplayLocal(embedUrl, durl);
    var pl = "";
    var variants = [];
    if (localRows.length) {
      variants = localRows.map(function (r) { return { name: r.name, url: r.url }; });
    } else {
      pl = await jcc_getText(vurl, embedUrl);
      variants = (pl && pl.indexOf("#EXTM3U") >= 0) ? jcc_parseMasterVariants(pl) : [];
    }
    var eps = [];
    var sEps = [];
    var items = [];
    var i;
    for (i = 0; i < variants.length; i++) {
      var vName = variants[i].name;
      var vAbs = jcc_absVariantUrl(variants[i].url, vurl);
      if (!vAbs) continue;
      eps.push({ name: vName, id: token + "@@" + vName, link: token + "@@" + vName });
      sEps.push({ title: vName, videoUrl: vAbs, episodeNumber: sEps.length + 1 });
      items.push({ id: vAbs, type: "url", title: title + " " + vName, name: vName, mediaType: "movie", seasonNumber: 1, episodeNumber: sEps.length, videoUrl: vAbs, link: vAbs, posterPath: pic, coverUrl: pic });
    }
    if (!sEps.length && pl && pl.indexOf("#EXTINF") >= 0) {
      eps.push({ name: "正片", id: token, link: token });
      sEps.push({ title: "正片", videoUrl: vurl, episodeNumber: 1 });
      items.push({ id: vurl, type: "url", title: title + " 正片", name: "正片", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: vurl, link: vurl, posterPath: pic, coverUrl: pic });
    }
    var result = {
      id: raw, type: "detail", title: title, link: durl,
      posterPath: pic, coverUrl: pic, backdropPath: pic, description: title,
      videoUrl: sEps.length ? sEps[0].videoUrl : "", playerType: "app"
    };
    if (sEps.length) {
      result.episodes = eps;
      result.seasons = [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }];
      result.episodeItems = items;
      result.childItems = items;
    } else {
      result.episodes = [
        { name: "正片", id: token, link: token },
        { name: "网页嗅探·兜底", id: "sniff:" + durl, link: "sniff:" + durl }
      ];
    }
    var tax = jcc_extractTaxonomyFromHtml(html);
    if (tax.peoples.length) result.peoples = tax.peoples;
    if (tax.genreItems.length) result.genreItems = tax.genreItems;
    return result;
  } catch (e) {
    return { id: raw || "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// stream 模块入口：点集时现解。取 Worker /v 回的 master，按实测 RESOLUTION
// 分档出流（1080p/720p/480p 由高到低，单档只出一行，绝不编造）；Worker
// /v 已把变体改写为 /p、把分片改写为 /s/<名>.ts（剥 PNG 头），这里直接用
// 其地址，不再二次包装。Worker 未解出（dual 502 死后端等）时交嗅探兜底。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jcc_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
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
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function jcc_avdbTierOf(name) {
  var t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(t)) return 1;
  return 0;
}

function jcc_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jcc_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jcc_unwrapLink === "function") ? jcc_unwrapLink(params) : "";
    if (lk) {
      var c2 = jcc_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jcc_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}
// ---- AVDB 外来流判定（补丁）：裸 m3u8/mp4 只有自家流 host 才算自家链接；
// AVDB 自带的外来流不算，先走回落现搜现解（无码优先），搜不到才最后透传。----

function jcc_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["javcc-hls.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javcc.me"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jcc_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jcc_avdbIsOwnStreamHost(u);
}

function jcc_avdbRawLinkOf(params) {
  var v = params, depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return v;
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.link === "string" && v.link) return v.link;
    if (typeof v.videoUrl === "string" && v.videoUrl) return v.videoUrl;
    if (typeof v.id === "string" && v.id) return v.id;
    if (typeof v.url === "string" && v.url) return v.url;
    if (v.item) { v = v.item; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    return "";
  }
  return "";
}

function jcc_avdbIsOwnLink(raw) {
  if (jcc_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jcc_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    if (typeof jcc_HOST !== "undefined" && jcc_HOST) host = String(jcc_HOST);
    else if (typeof BASE !== "undefined" && BASE) host = String(BASE);
    else if (typeof SITE !== "undefined" && SITE) host = String(SITE);
  } catch (e) {}
  if (!host) return true;
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jcc_loadResourceWrap(params) {
  var rawLink = jcc_avdbRawLinkOf(params);
  if (jcc_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jcc_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jcc_codeFromParams(params);
    if (!code) return [];
    var hits = await jcc_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jcc_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await jcc_loadDetail(target);
    var rows = jcc_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jcc_avdbTierOf(b.name) - jcc_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jcc_loadResource(params) {
  var rows = await jcc_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jcc_avdbRawLinkOf(params);
    if (jcc_avdbIsBareForeignStream(rawLink)) {
      var o = await jcc_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jcc_loadResourceOrig(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = params.link || params.url || params.id || "";
  if (!raw && params.item) raw = params.item.link || params.item.id || params.item.url || "";
  raw = String(raw || "").trim();
  if (!raw) return [];
  if (/^https?:\/\//.test(raw) && (raw.indexOf(".m3u8") >= 0 || raw.indexOf(jcc_WORKER) === 0)) {
    return [{ name: "播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jcc_UA } }];
  }
  if (raw.indexOf("sniff:") === 0) {
    var sd = raw.slice(6);
    return sd ? jcc_sniffRow(sd) : [];
  }
  var embed = "";
  var durl = "";
  var at = raw.indexOf("@@");
  if (at > 0) { embed = raw.slice(0, at); durl = raw.slice(at + 2); }
  if (!embed || !/^https?:\/\//.test(embed)) {
    // 旧 token 或只有详情地址：重抓详情页取 embed
    durl = /^https?:\/\//.test(raw) ? raw : jcc_HOST + "/" + raw.replace(/^\/+/, "");
    var html = await jcc_getText(durl, jcc_HOST + "/");
    if (!html) return jcc_sniffRow(durl);
    embed = jcc_extractEmbedUrl(html);
    if (!embed) return jcc_sniffRow(durl);
  }
  if (!durl) durl = jcc_HOST + "/";
  var local = await jcc_resolveVideplayLocal(embed, durl);
  if (local.length) {
    var lrows = [];
    for (var li = 0; li < local.length; li++) {
      lrows.push({ name: local[li].name, url: local[li].url, playerType: "system", customHeaders: { "User-Agent": jcc_UA, "Referer": embed } });
    }
    lrows.push({ name: "代理·兜底", url: jcc_workerVUrl(embed, durl), playerType: "system", customHeaders: { "User-Agent": jcc_UA, "Referer": embed } });
    return lrows;
  }
  var vurl = jcc_workerVUrl(embed, durl);
  var pl = await jcc_getText(vurl, embed);
  if (!pl || pl.indexOf("#EXTM3U") < 0) return jcc_sniffRow(durl);
  var variants = jcc_parseMasterVariants(pl);
  if (variants.length) {
    var rows = [];
    for (var i = 0; i < variants.length; i++) {
      rows.push({ name: variants[i].name, url: variants[i].url, playerType: "app", customHeaders: { "User-Agent": jcc_UA, "Referer": embed } });
    }
    return rows;
  }
  if (pl.indexOf("#EXTINF") >= 0) {
    return [{ name: "正片", url: vurl, playerType: "app", customHeaders: { "User-Agent": jcc_UA, "Referer": embed } }];
  }
  return jcc_sniffRow(durl);
}


var jct_HOST = "https://javct.net";

var jct_WORKER = "https://sextb-hls.li768435813.workers.dev";

var jct_SITE_FETCH = "https://site-fetch.li768435813.workers.dev";

var jct_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

var jct_B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";


function jct_t(v) {
  return String(v == null ? "" : v).trim();
}


function jct_cleanText(s) {
  return jct_t(jct_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " "));
}


function jct_firstMatch(text, re, idx) {
  var m = String(text || "").match(re);
  return m ? jct_t(m[idx || 1] || "") : "";
}


function jct_pageHeaders(referer) {
  return {
    "User-Agent": jct_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jct_HOST + "/"
  };
}


function jct_looksRealHtml(s) {
  return !!s && s.length > 2000 && !/Your request was blocked|Just a moment|Checking your browser|Attention Required|cf-challenge/i.test(s);
}


async function jct_httpGetText(url, headers) {
  var res = await Widget.http.get(url, { headers: headers, timeout: 15000 });
  return res && res.data != null ? String(res.data) : "";
}

// 取页三腿竞速：site-fetch / jina / 直连，首个真 HTML 立即胜出（不等慢腿）；
// 全部落空或 25 秒到时回 ""。拦截页不算真 HTML。

async function jct_getText(url, referer) {
  var headers = jct_pageHeaders(referer);
  var legs = [
    jct_httpGetText(jct_SITE_FETCH + "/?u=" + encodeURIComponent(url), headers),
    jct_httpGetText("https://r.jina.ai/" + url, {
      "User-Agent": jct_UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Referer": referer || jct_HOST + "/",
      "x-respond-with": "html"
    }),
    jct_httpGetText(url, headers)
  ];
  var first = await raceOnce();
  if (first) return first;
  await new Promise(function (r) { if (typeof setTimeout === "function") setTimeout(r, 1200); else r(); });
  return await raceOnce();
  async function raceOnce() {
  return await new Promise(function (resolve) {
    var done = false;
    var pending = legs.length;
    function finish(v) { if (!done) { done = true; resolve(v); } }
    legs.forEach(function (p) {
      Promise.resolve(p).then(function (v) {
        if (jct_looksRealHtml(v)) finish(v);
        else if (--pending === 0) finish("");
      }).catch(function () {
        if (--pending === 0) finish("");
      });
    });
    if (typeof setTimeout === "function") {
      setTimeout(function () { finish(""); }, 15000);
    }
  });
  }
}


async function jct_warmSession() { /* 会话配对已由 f4-sess 承担，暖会话不再需要 */ }

// 分页真相（2026-11-02 设备反馈 + jina 实测）：站方忽略 ?page=N（恒回第 1 页；
// 猫源侧表现为无限重复，REX 侧因去重表现为翻不出更多）；真实分页是分类 token
// 路径 + /pg-N（如 /uncensored-c8lkazew/pg-2；token 各分类不同、跨请求稳定，
// 须从第 1 页分页链接现取；取不到则 page>1 如实返回空数组，绝不回第 1 页内容充数）。

function jct_pagePrefix(html) {
  var m = String(html || "").match(/href=["']([^"']*?)\/pg-\d+["']/i);
  if (!m) return null;
  var p = m[1];
  if (!/^https?:\/\//i.test(p)) p = jct_HOST + (p.charAt(0) === "/" ? p : "/" + p);
  return p.replace(/\/+$/, "");
}


function jct_listBase(cat) {
  cat = jct_t(cat) || "/amateur";
  return (/^https?:\/\//i.test(cat) ? cat : jct_HOST + "/" + cat.replace(/^\/+/, "")).replace(/\/+$/, "");
}


function jct_slugifyName(nm) {
  return String(nm || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}


function jct_taxPathFromInput(v) {
  var s = String(v || "");
  if (!s) return "";
  var m = s.match(/\/(category|studio|tag|genre)\/([^/?#]+)/i);
  if (m) return m[1].toLowerCase() + "/" + m[2];
  if (s.indexOf("actor:") === 0) return "category/" + jct_slugifyName(s.slice(6));
  if (s.indexOf("tag:") === 0) return "category/" + jct_slugifyName(s.slice(4));
  return "";
}


async function jct_loadList(params) {
  params = params || {};
  var page = parseInt(params.page, 10) || 1;
  var cat = String(params.path || params.cat || "/amateur");
  if (!params.path && !params.cat) {
    var taxIn = params.peopleId || params.genreId || params.url || params.link || params.id || params.title || params.name || "";
    var tp = jct_taxPathFromInput(taxIn);
    if (tp) cat = tp;
    else if (taxIn && String(taxIn).indexOf("/") < 0) return jct_search({ keyword: String(taxIn), page: page });
  }
  var base = jct_listBase(cat);
  try {
    await jct_warmSession();
    if (page > 1) {
      // 第 2 页起取数失败也如实返回空（与 asianviralhub 末页口径一致），
      // 不出假卡、不回第 1 页内容；第 1 页的失败仍走下方可见报错。
      try {
        var firstHtml = await jct_getText(base, jct_HOST + "/");
        var prefix = jct_pagePrefix(firstHtml);
        if (!prefix) return [];
        var html = await jct_getText(prefix + "/pg-" + page, jct_HOST + "/");
        return jct_parseCards(html);
      } catch (e) {
        return [];
      }
    }
    var html = await jct_getText(base, jct_HOST + "/");
    return jct_listOrMsg(html, base);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + base }];
  }
}


function jct_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<a[^>]*href="(https:\/\/javct\.net\/v\/[a-z0-9\-]+|\/v\/[a-z0-9\-]+)"[^>]*class="[^"]*card__play[^"]*"[^>]*>([\s\S]{0,1500}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var href = m[1];
    if (href.indexOf("http") !== 0) href = jct_HOST + href;
    if (seen[href]) continue;
    seen[href] = 1;
    var pic = "";
    var before = html.slice(Math.max(0, m.index - 900), m.index);
    var imgRe = /<img[^>]*>/gi;
    var lastImg = null;
    var im;
    while ((im = imgRe.exec(before))) lastImg = im[0];
    if (lastImg) {
      var dm = lastImg.match(/data-src="([^"]+)"/i);
      var sm = lastImg.match(/src="([^"]+)"/i);
      var cand = (dm && dm[1]) || (sm && sm[1]) || "";
      if (cand && !/default-cover/i.test(cand) && cand.indexOf("data:image") !== 0) {
        pic = /^https?:\/\//i.test(cand) ? cand : jct_HOST + (cand.charAt(0) === "/" ? cand : "/" + cand);
      }
    }
    items.push({
      id: href,
      type: "url",
      title: "",
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: href,
      description: "",
      mediaType: "movie"
    });
    if (items.length >= 60) break;
  }
  var titles = [];
  var titleRe = /class="[^"]*card__title[^"]*"[^>]*>([\s\S]{0,500}?)<\/[^>]+>/gi;
  var tm;
  while ((tm = titleRe.exec(html))) titles.push(jct_cleanText(tm[1]));
  var codes = [];
  var codeRe = /<a[^>]*href="https:\/\/javct\.net\/v\/[a-z0-9\-]+"[^>]*>([A-Z0-9\-]{4,})<\/a>/gi;
  var cm;
  while ((cm = codeRe.exec(html))) codes.push(cm[1]);
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (titles[i]) it.title = titles[i];
    if (codes[i]) it.description = codes[i];
    if (!it.title) it.title = it.description || "JavCT";
    if (it.title && it.title.length >= 2) out.push(it);
  }
  return out;
}


function jct_listOrMsg(html, url) {
  if (!html) return [{ id: "empty", type: "url", title: "空页面" }];
  var list = jct_parseCards(html);
  return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + url }];
}


function jct_b64ToLatin1(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+\/=]/g, "");
  while (s.length % 4) s += "=";
  var out = "";
  for (var i = 0; i < s.length; i += 4) {
    var c0 = jct_B64_ALPHABET.indexOf(s.charAt(i));
    var c1 = jct_B64_ALPHABET.indexOf(s.charAt(i + 1));
    var c2 = jct_B64_ALPHABET.indexOf(s.charAt(i + 2));
    var c3 = jct_B64_ALPHABET.indexOf(s.charAt(i + 3));
    if (c0 < 0 || c1 < 0) break;
    out += String.fromCharCode((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out += String.fromCharCode(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out += String.fromCharCode(((c2 & 3) << 6) | c3);
  }
  return out;
}


function jct_latin1ToUtf8(s) {
  var out = "";
  var i = 0;
  while (i < s.length) {
    var c = s.charCodeAt(i);
    i++;
    if (c < 128) {
      out += String.fromCharCode(c);
    } else if ((c & 224) === 192 && i < s.length) {
      var c2 = s.charCodeAt(i);
      i++;
      out += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
    } else if ((c & 240) === 224 && i + 1 < s.length) {
      var d2 = s.charCodeAt(i);
      var d3 = s.charCodeAt(i + 1);
      i += 2;
      out += String.fromCharCode(((c & 15) << 12) | ((d2 & 63) << 6) | (d3 & 63));
    } else if ((c & 248) === 240 && i + 2 < s.length) {
      var e2 = s.charCodeAt(i);
      var e3 = s.charCodeAt(i + 1);
      var e4 = s.charCodeAt(i + 2);
      i += 3;
      var cp = ((c & 7) << 18) | ((e2 & 63) << 12) | ((e3 & 63) << 6) | (e4 & 63);
      cp -= 65536;
      out += String.fromCharCode(55296 + (cp >> 10), 56320 + (cp & 1023));
    } else {
      out += String.fromCharCode(c);
    }
  }
  return out;
}


function jct_xorDecrypt(enc, key) {
  if (!enc) return "";
  var decoded = jct_b64ToLatin1(enc);
  if (!key) return jct_latin1ToUtf8(decoded);
  var out = "";
  for (var i = 0; i < decoded.length; i++) {
    out += String.fromCharCode(decoded.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return jct_latin1ToUtf8(out);
}


function jct_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jct_search(params) {
  params = params || {};
  var wd = jct_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  var base = jct_HOST + "/search/" + encodeURIComponent(wd);
  var url = page === 1 ? base : base + "?page=" + page;
  try {
    await jct_warmSession();
    var html = await jct_getText(url, jct_HOST + "/");
    return jct_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


function jct_originOf(url) {
  var m = String(url || "").match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : "";
}

// ================= 播放链（v1.0.3） =================

// POST（带守卫）：site-fetch 先行（VM 已验：javct ajax 三线全通），直连兜底；
// 运行时无 post 方法或两腿都失败时返回 null，调用方按失败降级

async function jct_httpPostJson(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post !== "function") return null;
    var res = await Widget.http.post(url, bodyText, { headers: headers });
    var raw = res && res.data != null ? res.data : res;
    if (raw == null) return null;
    if (typeof raw === "string") {
      try { return JSON.parse(raw); } catch (e) { return null; }
    }
    return raw;
  } catch (e) {
    return null;
  }
}

// 会话配对解析：详情+ajax 必须同出口同会话（pt 绑 session，跨腿必死 E_XHR/E_TOK）。
// f4-sess（Vercel）在服务端完成配对回嵌页；失败再走旧 ajax 腿。

var jct_SESS_URL = "https://f4-sess-acme-a76e1.vercel.app/api/sess";
// f4-sess META：只取按钮名单+标题+封面（详情 HTML 三腿全灭时的兜底）

async function jct_sessMeta(durl) {
  try {
    var res = await Widget.http.get(jct_SESS_URL + "?u=" + encodeURIComponent(durl) + "&line=META", {
      headers: { "User-Agent": jct_UA },
      timeout: 30000
    });
    var body = res && res.data != null ? String(res.data) : "";
    var j = JSON.parse(body);
    if (j && j.ok && j.diag) return j.diag;
  } catch (e) { /* 忽略 */ }
  return null;
}


async function jct_sessEmbed(durl, lineName) {
  try {
    var u = jct_SESS_URL + "?u=" + encodeURIComponent(durl) + "&line=" + encodeURIComponent(lineName || "");
    var res = await Widget.http.get(u, { headers: { "User-Agent": jct_UA, "Accept": "application/json" }, timeout: 30000 });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    var o = null;
    try { o = body ? JSON.parse(body) : null; } catch (e) { o = null; }
    if (o && o.ok && o.embed) return String(o.embed);
  } catch (e) { /* 落旧腿 */ }
  return "";
}

// master 变体解析：有几档出几档（只读 RESOLUTION 实测，绝不编造）

function jct_variantsOfMaster(text, masterUrl) {
  var out = [];
  var lines = String(text || "").split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var s = jct_t(lines[i]);
    if (s.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
    var rm = s.match(/RESOLUTION=(\d+)x(\d+)/i);
    var h = rm ? parseInt(rm[2], 10) : 0;
    var url = "";
    for (var j = i + 1; j < lines.length && j <= i + 2; j++) {
      var u = jct_t(lines[j]);
      if (u && u.charAt(0) !== "#") { url = u; break; }
    }
    if (url) out.push({ h: h, url: jct_resolveAbs(url, masterUrl) });
  }
  out.sort(function (a, b) { return b.h - a.h; });
  return out;
}


function jct_isDoodHost(host) {
  return /playmogo\.com|doodstream|dood\.|d000d|doodapi/i.test(host || "");
}

// DoodStream 系：嵌页 -> /pass_md5/<id>/<token> -> 直链 mp4（设备 IP 现解现播）

async function jct_resolveDood(embed, durl) {
  try {
    var res = await Widget.http.get(embed, { headers: { "User-Agent": jct_UA, "Referer": durl || jct_HOST + "/" }, timeout: 20000 });
    var html = res && res.data != null ? String(res.data) : "";
    if (!html) return "";
    var m = html.match(/\/pass_md5\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/);
    if (!m) return "";
    var origin = jct_originOf(embed);
    var pm = await Widget.http.get(origin + "/pass_md5/" + m[1] + "/" + m[2], { headers: { "User-Agent": jct_UA, "Referer": embed }, timeout: 20000 });
    var base = pm && pm.data != null ? jct_t(String(pm.data)) : "";
    if (!/^https?:\/\//i.test(base)) return "";
    var rnd = "";
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for (var i = 0; i < 10; i++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
    return base + rnd + "?token=" + m[2] + "&expiry=" + Date.now();
  } catch (e) {
    return "";
  }
}


async function jct_ajaxPlayer(filmId, episode, pt, durl, lineName) {
  var se = await jct_sessEmbed(durl, lineName || "");
  if (se) return { player_embed: se };
  var ajaxUrl = jct_originOf(durl) + "/ajax/player";
  var body = "episode=" + encodeURIComponent(episode) + "&filmId=" + encodeURIComponent(filmId) + "&pt=" + encodeURIComponent(pt);
  var headers = {
    "User-Agent": jct_UA,
    "Referer": durl,
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest"
  };
  var j = await jct_httpPostJson(jct_SITE_FETCH + "/?u=" + encodeURIComponent(ajaxUrl), body, headers);
  if (j && (j.player || j.player_enc)) return j;
  j = await jct_httpPostJson(ajaxUrl, body, headers);
  if (j && (j.player || j.player_enc)) return j;
  return null;
}


function jct_parseDetailButtons(html) {
  var btns = [];
  var btnRe = /<button[^>]*class="[^"]*btn-player[^"]*"[^>]*>([\s\S]{0,80}?)<\/button>/gi;
  var bm;
  while ((bm = btnRe.exec(html))) {
    var tag = bm[0];
    if (/btn-player-vip/i.test(tag)) continue;
    var dm = tag.match(/data-id="(\d+)"/i);
    var sm = tag.match(/data-source="(\d+)"/i);
    var name = jct_cleanText(bm[1]) || "播放";
    var episode = dm ? dm[1] : "";
    if (!episode) continue;
    btns.push({ name: name, episode: episode, filmId: sm ? sm[1] : "" });
  }
  return btns;
}


function jct_embedOfPlayer(json, pk) {
  if (!json || json.error) return "";
  if (json.player_embed) return String(json.player_embed);
  var playerHtml = "";
  if (json.player_enc) playerHtml = jct_xorDecrypt(json.player_enc, pk || "");
  else if (json.player) playerHtml = String(json.player);
  if (!playerHtml) return "";
  var em = playerHtml.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/i) || playerHtml.match(/<iframe[^>]+src="(\/\/[^"]+)"/i);
  if (em) {
    var embed = em[1];
    if (embed.indexOf("//") === 0) embed = "https:" + embed;
    return embed;
  }
  var mm = playerHtml.match(/https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4)(?:\?[^"'\s<>]*)?/i);
  return mm ? mm[0] : "";
}

// 主播单最高分辨率（只读实测值，没有就回 0，绝不编造）

function jct_topResOf(text) {
  var top = 0;
  var re = /RESOLUTION=(\d+)x(\d+)/gi;
  var m;
  while ((m = re.exec(String(text || "")))) {
    var h = parseInt(m[2], 10) || 0;
    if (h > top) top = h;
  }
  return top;
}

// 探播单：{alive: true 主播单可读 / false 明确死了 / null 探不到}；探不到按活处理，不藏线

async function jct_probePlaylist(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": jct_UA }, timeout: 7000 });
    var body = res && res.data != null ? String(res.data) : "";
    if (body.indexOf("#EXTM3U") >= 0) return { alive: true, topH: jct_topResOf(body) };
    if (/no playable playlist|embed fetch|f4 embed|playlist fetch failed|not a playlist|bad u/i.test(body)) return { alive: false, topH: 0 };
    return { alive: null, topH: 0 };
  } catch (e) {
    return { alive: null, topH: 0 };
  }
}


function jct_jsUnescapeSingle(s) {
  return String(s || "").replace(/\\(.)/g, function (m, c) {
    if (c === "n") return "\n";
    if (c === "r") return "\r";
    if (c === "t") return "\t";
    return c;
  });
}

// 纯字符串 Dean Edwards packer 解包（Worker 同款逻辑，禁 eval，纯字符串运算）

function jct_unpackDeanEdwards(html) {
  var m = String(html || "").match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return "";
  var p = jct_jsUnescapeSingle(m[1]);
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = jct_jsUnescapeSingle(m[4]).split("|");
  var enc = function (n) {
    return (n < a ? "" : enc(Math.floor(n / a))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36));
  };
  var i = c;
  while (i--) {
    if (k[i]) {
      var word = k[i];
      p = p.replace(new RegExp("\\b" + enc(i) + "\\b", "g"), function () { return word; });
    }
  }
  return p;
}

// 从解包文本提取 hls 链接：hls2/hls3/hls4…，兜底找 file: 的 m3u8

function jct_extractHlsLinks(text) {
  var links = {};
  var re = /"hls(\d+)"\s*:\s*"([^"]+)"/g;
  var m;
  while ((m = re.exec(String(text || "")))) links["hls" + m[1]] = m[2];
  if (!Object.keys(links).length) {
    var f = String(text || "").match(/"file"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/) || String(text || "").match(/(https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*)/);
    if (f) links.hls2 = f[1];
  }
  return links;
}


function jct_resolveAbs(uri, base) {
  uri = jct_t(uri);
  if (!uri) return "";
  if (/^https?:\/\//i.test(uri)) return uri;
  if (uri.indexOf("//") === 0) return "https:" + uri;
  var m = String(base || "").match(/^(https?:\/\/[^\/]+)(\/.*)?$/i);
  if (!m) return uri;
  var origin = m[1];
  var path = m[2] || "/";
  if (uri.charAt(0) === "/") return origin + uri;
  var dir = path.slice(0, path.lastIndexOf("/") + 1);
  return origin + dir + uri;
}

// 直解嵌页：取嵌页（设备 IP）→ 解 packer → hls3（无 token）优先、hls2 次之；
// 拉 master 出变体行（有几档出几档）；hls4 不要（PNG 假头广告播单）。
// 返回 {url, topH, variants} 或 null。

async function jct_extractDirectHls(embed, referer) {
  try {
    var res = await Widget.http.get(embed, { headers: { "User-Agent": jct_UA, "Referer": referer || jct_HOST + "/" }, timeout: 20000 });
    var html = res && res.data != null ? String(res.data) : "";
    if (!html) return null;
    var links = jct_extractHlsLinks(jct_unpackDeanEdwards(html) || html);
    var order = [links.hls3, links.hls2];
    for (var oi = 0; oi < order.length; oi++) {
      var raw = order[oi];
      if (!raw) continue;
      var url = jct_resolveAbs(raw, embed);
      var mt = "";
      try {
        var pr = await Widget.http.get(url, { headers: { "User-Agent": jct_UA, "Referer": embed, "Origin": jct_originOf(embed) }, timeout: 15000 });
        mt = pr && pr.data != null ? String(pr.data) : "";
      } catch (e) { mt = ""; }
      if (mt.indexOf("#EXTM3U") >= 0) {
        var vars = jct_variantsOfMaster(mt, url);
        var topH = vars.length ? vars[0].h : jct_topResOf(mt);
        return { url: url, topH: topH, variants: vars };
      }
      // 探不到播单也回地址（设备出口与探活出口可能不同），无变体信息
      if (oi === order.length - 1 || !order[oi + 1]) return { url: url, topH: 0, variants: [] };
    }
    return null;
  } catch (e) {
    return null;
  }
}

// 单条线解线：F4 走 Worker /f4（Origin 锁链、PNG 剥头都在 Worker 内）；
// VidHide 系设备直解（同 IP 现解现播，带 Referer/Origin）；Dood 系 pass_md5 直链；
// Worker /v 与站内嗅探作回落。

function jct_isF4Host(host) {
  return /f4scdn\.com|f4jav\.xyz|f4splay\.vip/i.test(host || "");
}

function jct_hostOf(url) {
  var m = String(url || "").match(/^https?:\/\/([^\/]+)/i);
  return m ? m[1] : "";
}

function jct_workerUrl(embed, durl) {
  var host = jct_hostOf(embed);
  var path = jct_isF4Host(host) ? "/f4" : "/v";
  return jct_WORKER + path + "?u=" + encodeURIComponent(embed) + "&r=" + encodeURIComponent(durl);
}


async function jct_resolveLine(name, embed, durl) {
  var rows = [];
  var host = jct_hostOf(embed);
  var f4 = jct_isF4Host(host);
  var wUrl = jct_workerUrl(embed, durl);
  if (f4) {
    var fp = await jct_probePlaylist(wUrl, { "User-Agent": jct_UA });
    rows.push({ title: name + (fp.alive && fp.topH ? " · " + fp.topH + "p" : ""), videoUrl: wUrl, playerType: "system", customHeaders: { "User-Agent": jct_UA }, live: fp.alive === false ? false : true });
    return rows;
  }
  if (jct_isDoodHost(host)) {
    var du = await jct_resolveDood(embed, durl);
    if (du) {
      rows.push({ title: name + "·直链", videoUrl: du, playerType: "system", customHeaders: { "User-Agent": jct_UA, "Referer": embed }, live: true });
    }
    rows.push({ title: name + "·站内播放", videoUrl: embed, playerType: "app", customHeaders: { "User-Agent": jct_UA, "Referer": durl }, live: true });
    return rows;
  }
  var d = await jct_extractDirectHls(embed, durl);
  if (d) {
    var hdrs = { "User-Agent": jct_UA, "Referer": embed, "Origin": jct_originOf(embed) };
    if (d.variants && d.variants.length > 1) {
      var hi = d.variants.filter(function (v) { return v.h >= 720; });
      var use = hi.length ? hi : d.variants;
      for (var vi = 0; vi < use.length; vi++) {
        rows.push({ title: name + "·" + (use[vi].h ? use[vi].h + "p" : "直链"), videoUrl: use[vi].url, playerType: "system", customHeaders: hdrs, live: true });
      }
    } else {
      rows.push({ title: name + "·直链" + (d.topH ? "·" + d.topH + "p" : ""), videoUrl: d.url, playerType: "system", customHeaders: hdrs, live: true });
    }
  }
  var probe = await jct_probePlaylist(wUrl, { "User-Agent": jct_UA });
  if (probe.alive) {
    rows.push({ title: name + "·中转" + (probe.topH ? "·" + probe.topH + "p" : ""), videoUrl: wUrl, playerType: "system", customHeaders: { "User-Agent": jct_UA }, live: true });
  }
  rows.push({ title: name + "·站内播放", videoUrl: embed, playerType: "app", customHeaders: { "User-Agent": jct_UA, "Referer": durl }, live: true });
  return rows;
}


function jct_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}


function jct_lineToken(durl, line) {
  return "@@JC:" + encodeURIComponent(durl) + ":" + line;
}


function jct_parseLineToken(raw) {
  var s = jct_t(raw);
  if (s.indexOf("@@JC:") !== 0) return null;
  var rest = s.slice(5);
  var i = rest.lastIndexOf(":");
  if (i < 0) return null;
  try {
    return { durl: decodeURIComponent(rest.slice(0, i)), line: rest.slice(i + 1) };
  } catch (e) {
    return null;
  }
}

// 详情页线路入口（manko 1.0.3 同款结构）：每条线同时进 episodes、seasons[0].episodes、
// episodeItems，集内带 videoUrl；顶层 videoUrl 取首个 system 行。


function jct_taxAbs(u) {
  var s = String(u || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return jct_HOST + s;
  return jct_HOST + "/" + s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 或 search 取该分类的全部影片）。

var jct_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jct_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

var jct_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

var jct_TAX_AFTER_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/pornstars?\/|\/performers?\/|\/models?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\/|\/studios?\/|\/directors?\/|\/codes?\//i;


function jct_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jct_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jct_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jct_taxAbs(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(jct_TAX_AFTER_RE)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jct_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jct_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function jct_taxWire(ret, html) {
  if (!ret || !html) return ret;
  var tax = jct_extractTaxonomyFromHtml(html);
  if (tax.peoples.length) ret.peoples = tax.peoples;
  if (tax.genreItems.length) ret.genreItems = tax.genreItems;
  return ret;
}


function jct_taxPathOf(url) {
  var s = String(url || "").replace(/^https?:\/\/[^/]+/i, "").split("?")[0].split("#")[0].replace(/^\/+|\/+$/g, "");
  return s;
}


function jct_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}


async function jct_loadDetail(link) {
    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = String(jct_unwrapLink(link) || "");
      if (taxUrl && (jct_TAX_ACTRESS_RE.test(taxUrl) || jct_TAX_GENRE_RE.test(taxUrl))) {
        var taxIsActress = jct_TAX_ACTRESS_RE.test(taxUrl);
        var taxName = jct_taxNameOf(taxUrl);
        var taxWorks = await jct_loadList({ path: jct_taxPathOf(taxUrl), page: 1 });
        if (!Array.isArray(taxWorks)) taxWorks = [];
        var taxReal = taxWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return {
          id: taxUrl,
          type: "detail",
          mediaType: "movie",
          title: taxName || (taxIsActress ? "演员" : "分类"),
          link: taxUrl,
          description: (taxIsActress ? "演员" : "分类") + " · 共 " + taxReal.length + " 部作品",
          videoUrl: "",
          childItems: [],
          relatedItems: taxReal.length ? taxReal : taxWorks
        };
      }
    } catch (eTax) {}

  var rawBare = String(jct_unwrapLink(link) || "");
  if (rawBare && rawBare.indexOf("/") < 0 && rawBare.indexOf(":") < 0 && !/^\d+$/.test(rawBare) && !/^[a-z0-9]+-\d/i.test(rawBare)) {
    var bSlug = jct_slugifyName(rawBare);
    var bWorks = [];
    if (bSlug) bWorks = await jct_loadList({ path: "category/" + bSlug, page: 1 });
    if (!Array.isArray(bWorks) || !bWorks.length || bWorks[0].id === "empty") bWorks = await jct_search({ keyword: rawBare, page: 1 });
    var bReal = bWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "empty"; });
    return {
      id: rawBare, type: "detail", mediaType: "movie", title: rawBare, link: rawBare,
      description: "分类 · 共 " + bReal.length + " 部作品",
      videoUrl: "", childItems: [], relatedItems: bReal.length ? bReal : bWorks
    };
  }

  var url = String(jct_unwrapLink(link) || "");
  try {
    if (!/^https?:\/\//i.test(url)) url = jct_HOST + (url.charAt(0) === "/" ? url : "/" + url);
    if (!url) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    await jct_warmSession();
    var metaP = jct_sessMeta(url);
    var html = await jct_getText(url, jct_HOST + "/");
    var meta = await metaP;
    if (!html && !(meta && meta.btns && meta.btns.length)) return { id: url, type: "url", title: "JavCT", description: "未找到播放地址" };
    html = html || "";
    var cands = [];
    var ogt = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    if (ogt) cands.push(ogt[1]);
    var sht = html.match(/<h1[^>]*class="[^"]*section__title[^"]*"[^>]*>([\s\S]{0,400}?)<\/h1>/i);
    if (sht) cands.push(sht[1]);
    var h1t = html.match(/<h1[^>]*>([\s\S]{0,400}?)<\/h1>/i);
    if (h1t) cands.push(h1t[1]);
    var title = "JavCT";
    for (var ci = 0; ci < cands.length; ci++) {
      var ct = jct_cleanText(cands[ci]);
      if (ct && !/^(403|404|500|Forbidden|Not Found)/i.test(ct)) { title = ct; break; }
    }
    var cover = jct_firstMatch(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    if (!cover) cover = jct_firstMatch(html, /(https:\/\/cdn001\.imggle\.net\/[^"'\s<>]+)/i);
    var filmM = html.match(/filmId\s*=\s*["']?(\d+)/i) || html.match(/data-source="(\d+)"/i);
    var filmId = filmM ? filmM[1] : "";
    var pt = jct_firstMatch(html, /window\.__pt\s*=\s*"([^"]+)"/i);
    var pk = jct_firstMatch(html, /window\.__pk\s*=\s*"([^"]+)"/i);
    var btns = jct_parseDetailButtons(html);
    if (!btns.length && meta && meta.btns && meta.btns.length) {
      btns = meta.btns.map(function (n) { return { name: n, episode: "", filmId: "" }; });
    }
    if (title === "JavCT" && meta && meta.title) title = jct_cleanText(meta.title);
    if (!cover && meta && meta.cover) cover = meta.cover;
    for (var bi = 0; bi < btns.length; bi++) {
      if (!btns[bi].filmId) btns[bi].filmId = filmId;
    }
    if (!btns.length) {
      return { id: url, type: "url", title: title, description: "未找到播放地址" };
    }
    // 全部按钮并行 ajax（VM 已验：site-fetch 腿三线全通）
    var ajaxed = await Promise.all(btns.map(function (b) {
      return jct_ajaxPlayer(b.filmId, b.episode, pt, url, b.name).then(function (j) {
        return { name: b.name, episode: b.episode, filmId: b.filmId, embed: jct_embedOfPlayer(j, pk) };
      }).catch(function () {
        return { name: b.name, episode: b.episode, filmId: b.filmId, embed: "" };
      });
    }));
    // 有嵌页的线并行解线；没嵌页的线只出详情页嗅探行（点它走 loadResource 再解一次）
    var lineRows = await Promise.all(ajaxed.map(function (a) {
      if (a.embed) return jct_resolveLine(a.name, a.embed, url);
      return [{ title: a.name + "·站内播放", videoUrl: url, playerType: "app", customHeaders: { "User-Agent": jct_UA, "Referer": url }, live: true }];
    }));
    var eps = [];
    var seasonEps = [];
    var items = [];
    var liveArr = [];
    for (var li = 0; li < lineRows.length; li++) {
      var rows = lineRows[li];
      for (var ri = 0; ri < rows.length; ri++) {
        var row = rows[ri];
        var tok = jct_lineToken(url, ajaxed[li].name);
        eps.push({ name: row.title, link: tok });
        var se = { title: row.title, episodeNumber: eps.length };
        se.videoUrl = row.videoUrl;
        seasonEps.push(se);
        items.push({
          id: tok,
          type: "url",
          title: row.title,
          mediaType: "movie",
          posterPath: cover,
          link: tok,
          episode: eps.length,
          episodeNumber: eps.length,
          seasonIndex: 1,
          seasonNumber: 1,
          videoUrl: row.videoUrl,
          playerType: row.playerType,
          customHeaders: row.customHeaders
        });
        liveArr.push(row.live !== false);
      }
    }
    if (!items.length) {
      return { id: url, type: "url", title: title, description: "未找到播放地址" };
    }
    var topUrl = "";
    var topType = "app";
    for (var k = 0; k < items.length; k++) {
      if (items[k].playerType === "system" && liveArr[k]) { topUrl = items[k].videoUrl; topType = "system"; break; }
    }
    if (!topUrl) {
      for (var k2 = 0; k2 < items.length; k2++) {
        if (items[k2].playerType !== "system") { topUrl = items[k2].videoUrl; topType = items[k2].playerType; break; }
      }
    }
    if (!topUrl) { topUrl = items[0].videoUrl; topType = items[0].playerType; }
    return jct_taxWire({
      id: url,
      type: "detail",
      title: title,
      link: url,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      videoUrl: topUrl,
      playerType: topType,
      customHeaders: { "User-Agent": jct_UA, "Referer": url },
      episodes: eps,
      seasons: [{ seasonNumber: 1, title: "线路", name: "线路", episodes: seasonEps }],
      episodeItems: items,
      childItems: items
    }, html);
  } catch (e) {
    return { id: url || String(link || "err"), type: "url", title: "JavCT", description: "未找到播放地址" };
  }
}

// 点播回落入口：点哪条解哪条；所有取数包 try/catch，绝不抛错。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jct_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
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
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function jct_avdbTierOf(name) {
  var jct_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jct_t)) return 1;
  return 0;
}

function jct_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jct_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jct_unwrapLink === "function") ? jct_unwrapLink(params) : "";
    if (lk) {
      var c2 = jct_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jct_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}
// ---- AVDB 外来流判定（补丁）：裸 m3u8/mp4 只有自家流 host 才算自家链接；
// AVDB 自带的外来流不算，先走回落现搜现解（无码优先），搜不到才最后透传。----

function jct_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["sextb-hls.li768435813.workers.dev", "site-fetch.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javct.net"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jct_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jct_avdbIsOwnStreamHost(u);
}

function jct_avdbRawLinkOf(params) {
  var v = params, depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return v;
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.link === "string" && v.link) return v.link;
    if (typeof v.videoUrl === "string" && v.videoUrl) return v.videoUrl;
    if (typeof v.id === "string" && v.id) return v.id;
    if (typeof v.url === "string" && v.url) return v.url;
    if (v.item) { v = v.item; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    return "";
  }
  return "";
}

function jct_avdbIsOwnLink(raw) {
  if (jct_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jct_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jct_loadResourceWrap(params) {
  var rawLink = jct_avdbRawLinkOf(params);
  if (jct_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jct_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jct_codeFromParams(params);
    if (!code) return [];
    var hits = await jct_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var _lk0 = String(it.link || it.id || "");
      var _tt0 = String(it.title || "");
      if (_lk0.indexOf("/empty") >= 0 || _tt0.indexOf("没有找到") >= 0 || _tt0.indexOf("没有相关") >= 0 || _tt0.toLowerCase().indexOf("not found") >= 0) continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jct_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var rows = [];
    try {
      var rr = await jct_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await jct_loadDetail(target);
        rows = jct_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return jct_avdbTierOf(b.name) - jct_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jct_loadResource(params) {
  var rows = await jct_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jct_avdbRawLinkOf(params);
    if (jct_avdbIsBareForeignStream(rawLink)) {
      var o = await jct_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jct_loadResourceOrig(params) {
  var raw = jct_unwrapLink(params);
  if (!raw && params && typeof params === "object") raw = jct_unwrapLink(params.item);
  if (!raw) return [];
  try {
    // 已是 Worker 直链：直接出 system 行
    if (raw.indexOf(jct_WORKER + "/f4?") === 0 || raw.indexOf(jct_WORKER + "/v?") === 0) {
      return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": jct_UA } }];
    }
    // 详情页地址：重跑详情，取其全部行
    if (raw.indexOf(jct_HOST + "/v/") === 0 || raw.indexOf("/v/") === 0) {
      var d = await jct_loadDetail(raw);
      var rows2 = [];
      var items2 = d.episodeItems || [];
      for (var qi = 0; qi < items2.length; qi++) {
        if (items2[qi].videoUrl) rows2.push({ name: items2[qi].title, url: items2[qi].videoUrl, playerType: items2[qi].playerType || "system", customHeaders: items2[qi].customHeaders });
      }
      return rows2;
    }
    // 已是嵌页直链：交 WebView 嗅探
    if (/^https?:\/\//.test(raw) && raw.indexOf("@@JC:") !== 0) {
      return [{ name: "站内播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jct_UA } }];
    }
    var tok = jct_parseLineToken(raw);
    if (tok) {
      var durl = tok.durl;
      var line = tok.line;
      var se0 = await jct_sessEmbed(durl, line);
      if (se0) {
        var rows0 = await jct_resolveLine(line, se0, durl);
        var out0 = [];
        for (var r0 = 0; r0 < rows0.length; r0++) {
          out0.push({ name: rows0[r0].title, url: rows0[r0].videoUrl, playerType: rows0[r0].playerType, customHeaders: rows0[r0].customHeaders });
        }
        if (out0.length) return out0;
      }
      var html = await jct_getText(durl, jct_HOST + "/");
      if (!html) return [];
      var filmM = html.match(/filmId\s*=\s*["']?(\d+)/i) || html.match(/data-source="(\d+)"/i);
      var filmId = filmM ? filmM[1] : "";
      var pt = jct_firstMatch(html, /window\.__pt\s*=\s*"([^"]+)"/i);
      var pk = jct_firstMatch(html, /window\.__pk\s*=\s*"([^"]+)"/i);
      var btns = jct_parseDetailButtons(html);
      var target = null;
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].name === line) { target = btns[i]; break; }
      }
      if (!target && btns.length) target = btns[0];
      if (!target) return [];
      if (!target.filmId) target.filmId = filmId;
      var j = await jct_ajaxPlayer(target.filmId, target.episode, pt, durl, target.name);
      var embed = jct_embedOfPlayer(j, pk);
      if (!embed) return [{ name: "站内播放", url: durl, playerType: "app", customHeaders: { "User-Agent": jct_UA, "Referer": durl } }];
      var rows = await jct_resolveLine(target.name, embed, durl);
      var out = [];
      for (var ri = 0; ri < rows.length; ri++) {
        out.push({ name: rows[ri].title, url: rows[ri].videoUrl, playerType: rows[ri].playerType, customHeaders: rows[ri].customHeaders });
      }
      return out;
    }
    return [];
  } catch (e) {
    return [];
  }
}

