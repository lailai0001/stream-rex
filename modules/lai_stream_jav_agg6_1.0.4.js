// JAV聚合6 stream 资源模块 for REX (lai_stream_jav_agg6 v1.0.3)
// 22 腿大聚合拆分之其一（2026-11-30）：22 腿并行太慢，拆成 6 个 4 腿聚合，
// 本模块只含 JavTubs、OpenLoad、SexTB、JavXXX 2 条腿，逻辑与大聚合一致（无码优先、720p+、去重、上限 24 行）。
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
  id: "lai_stream_jav_agg6",
  title: "JAV聚合6",
  version: "1.0.4",
  requiredVersion: "0.0.1",
  description: "JAV聚合6 stream：按番号聚合 JavTubs、OpenLoad、SexTB、JavXXX、Supjav 播放源（无码优先，无匹配返回空）",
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
  { name: "JavTubs", fn: jtb_loadResource },
  { name: "OpenLoad", fn: opl_loadResource },
  { name: "SexTB", fn: sxbStreamRows },
  { name: "JavXXX", fn: jxx_loadResource },
  { name: "Supjav", fn: spj_loadResource }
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


var jtb_BASE = "https://javtubs.com";

var jtb_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";


function jtb_t(v) {
  return String(v == null ? "" : v).trim();
}


function jtb_decodeEntities(s) {
  var out = String(s || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  out = out.replace(/&#x([0-9a-fA-F]+);/g, function (a, h) {
    try { return String.fromCharCode(parseInt(h, 16)); } catch (e) { return a; }
  });
  out = out.replace(/&#(\d+);/g, function (a, d) {
    try { return String.fromCharCode(parseInt(d, 10)); } catch (e) { return a; }
  });
  return out;
}


function jtb_pageHeaders(referer) {
  return {
    "User-Agent": jtb_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": referer || jtb_BASE + "/"
  };
}


function jtb_playHeaders() {
  return { "User-Agent": jtb_UA, "Referer": jtb_BASE + "/" };
}


async function jtb_fetchFinal(url, referer) {
  try {
    var cur = url;
    for (var hop = 0; hop < 4; hop++) {
      var res = await Widget.http.get(cur, { headers: jtb_pageHeaders(referer), timeout: 15000 });
      if (!res) return { body: "", finalUrl: cur };
      var h = res.headers || {};
      var loc = h.location || h.Location || "";
      var st = res.status;
      if (loc && (st === 301 || st === 302 || st === 303 || st === 307 || st === 308 || res.data == null || String(res.data).length < 200)) {
        cur = /^https?:\/\//i.test(loc) ? loc : (function () { var om = String(cur).match(/^(https?:\/\/[^\/]+)/); return om ? om[1] + (loc.charAt(0) === "/" ? loc : "/" + loc) : loc; })();
        continue;
      }
      return { body: res.data != null ? String(res.data) : "", finalUrl: cur };
    }
    return { body: "", finalUrl: cur };
  } catch (e) {
    return { body: "", finalUrl: url };
  }
}

async function jtb_fetchText(url, referer) {
  var r = await jtb_fetchFinal(url, referer);
  return r.body;
}


async function jtb_postForm(url, body, referer) {
  try {
    var res = await Widget.http.post(url, body, { headers: {
      "User-Agent": jtb_UA,
      "Referer": referer || jtb_BASE + "/",
      "Accept": "*/*",
      "Content-Type": "application/x-www-form-urlencoded"
    } });
    if (!res || res.data == null) return "";
    return String(res.data);
  } catch (e) {
    return "";
  }
}


function jtb_slugCode(durl) {
  var slug = String(durl || "").replace(/\/$/, "").split("/").pop() || "";
  var m = slug.match(/^([a-z]+-\d+)/i);
  return m ? m[1].toUpperCase() : slug.toUpperCase();
}

// 列表卡片：<div class="post-entry-1"><a href="/<slug>" title="<CODE>">
//   <img src="https://javqw.com/u2/<hash>.jpg" ...>

function jtb_parseCards(html) {
  var out = [];
  var seen = {};
  if (!html) return out;
  var re = /<div class="post-entry-1">[\s\S]*?<a href="(\/[^"]+)" title="([^"]*)">[\s\S]*?<img[^>]*src="([^"]+)"[^>]*>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1];
    if (seen[href]) continue;
    seen[href] = true;
    var name = jtb_decodeEntities(m[2] || "").trim();
    var pic = m[3] || "";
    if (!name) name = jtb_slugCode(href);
    if (!pic) continue;
    var link = jtb_BASE + href;
    out.push({
      id: link,
      type: "url",
      title: name,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: link,
      description: "",
      mediaType: "movie"
    });
  }
  return out;
}


function jtb_listUrl(path, page) {
  if (path === "rm") {
    return jtb_BASE + "/search?s=" + encodeURIComponent("reducing mosaic") + (page > 1 ? "&page=" + page : "");
  }
  if (path === "latest") {
    return jtb_BASE + "/new-post" + (page > 1 ? "/page/" + page : "");
  }
  if (path === "featured") {
    return jtb_BASE + "/featured" + (page > 1 ? "/page/" + page : "");
  }
  return jtb_BASE + "/" + path + (page > 1 ? "/page/" + page : "");
}


async function jtb_loadList(params) {
  params = params || {};
  var page = parseInt(params.page, 10) || 1;
  var path = String(params.path || params.cat || params.zone || params.peopleId || params.genreId || "latest");
  if (/^https?:\/\//i.test(path)) path = path.replace(/^https?:\/\/[^/]+\//, "");
  if (path.charAt(0) === "/") path = path.slice(1);
  try {
    var html = await jtb_fetchText(jtb_listUrl(path, page));
    var list = jtb_parseCards(html);
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg }];
  }
}


function jtb_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jtb_search(params) {
  params = params || {};
  var wd = jtb_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  try {
    var html = await jtb_fetchText(jtb_BASE + "/search?s=" + encodeURIComponent(wd) + (page > 1 ? "&page=" + page : ""));
    var list = jtb_parseCards(html);
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg }];
  }
}

// ---------- 播放链 ----------
// VidHide embed 页内 packed JS 解包（Dean Edwards packer，纯字符串替换，
// 不用 eval；解包失败回 ""，调用方走 embed 回落）。
// 注意：payload 内含单引号串（如 '28',），直接找第一个 "'," 会截断；
// 须逐个候选校验其后是 "<数字>,<数字>,'" 的参数形才算真正的 payload 尾。

function jtb_unpackPacked(html) {
  var s = String(html || "");
  var i = s.indexOf("eval(function(p,a,c,k,e,d){");
  if (i < 0) return "";
  var j = s.indexOf("}('", i);
  if (j < 0) return "";
  var pStart = j + 3;
  var k1 = -1;
  var a = 0;
  var c0 = 0;
  var kStr = "";
  var pos = pStart;
  while (true) {
    var q = s.indexOf("',", pos);
    if (q < 0) return "";
    var rest = s.slice(q + 2);
    var m = rest.match(/^(\d+),(\d+),'/);
    if (m) {
      k1 = q;
      a = parseInt(m[1], 10);
      c0 = parseInt(m[2], 10);
      kStr = rest.slice(m[0].length);
      break;
    }
    pos = q + 2;
  }
  var p = s.slice(pStart, k1);
  var kEnd = kStr.indexOf("'.split('|')");
  if (kEnd < 0) return "";
  var k = kStr.slice(0, kEnd).split("|");
  var out = p;
  var c = c0;
  while (c--) {
    if (k[c]) out = out.replace(new RegExp("\\b" + c.toString(a) + "\\b", "g"), k[c]);
  }
  if (out.indexOf("hls2") < 0 && out.indexOf("jwplayer") < 0) return "";
  return out;
}


function jtb_labelOf(h) {
  if (h >= 1080) return "1080p";
  if (h >= 720) return "720p";
  if (h >= 480) return "480p";
  if (h > 0) return h + "p";
  return "自适应";
}

// master 地址提取（容忍写法）：hls2（冒号前后可有空白）→ jwplayer file
// （含 master.m3u8）。解包文本里 hls2 可能是相对地址 "/stream/.../master.m3u8"；
// 反斜杠转义（\/、\u0026）要还原；相对地址按嵌页 origin 补全。

function jtb_masterFromUnpacked(up, embed) {
  var u = "";
  var m = up.match(/"hls3"\s*:\s*"([^"]+)"/);
  if (m) u = m[1];
  if (!u) {
    m = up.match(/"hls2"\s*:\s*"([^"]+)"/);
    if (m) u = m[1];
  }
  if (!u) {
    m = up.match(/"file"\s*:\s*"([^"]*master\.m3u8[^"]*)"/);
    if (m) u = m[1];
  }
  if (!u) return "";
  u = u.replace(/\\\//g, "/").replace(/\\u0026/g, "&").replace(/\\"/g, '"');
  var out = "";
  if (/^https?:\/\//i.test(u)) out = u;
  else if (u.charAt(0) === "/") {
    var om = String(embed || "").match(/^(https?:\/\/[^\/]+)/);
    out = om ? om[1] + u : "";
  } else out = u;
  // 必须是播单地址（含 .m3u8）才认：解包文本里 hls2 有时是相对页路径
  // （如 "/v/<id>"），补成 origin 后就是嵌页地址本身——那是 HTML 播放器页，
  // 不是视频流，交给播放器必失败。非播单地址直接丢弃，走站内嗅探回落。
  if (!out || (out.indexOf(".m3u8") < 0 && out.indexOf(".txt") < 0)) return "";
  return out;
}

// 变体地址补全：绝对地址原样；/ 开头按 master origin；其余按 master 所在目录。

function jtb_resolveVariantUrl(masterUrl, uri) {
  if (/^https?:\/\//i.test(uri)) return uri;
  var om = String(masterUrl || "").match(/^(https?:\/\/[^\/]+)/);
  if (uri.charAt(0) === "/") return om ? om[1] + uri : uri;
  var dir = String(masterUrl || "").replace(/[^\/]*$/, "");
  return dir + uri;
}

// 变体解析（猫源 variantForTier 同款行扫描）：只认 #EXT-X-STREAM-INF 行后
// 第一个非 # 行；按高度从高到低；同档去重。

function jtb_parseVariants(mt, masterUrl) {
  var lines = String(mt || "").split("\n");
  var vars = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
    var rm = line.match(/RESOLUTION=(\d+)x(\d+)/);
    var h = rm ? parseInt(rm[2], 10) || 0 : 0;
    var uri = "";
    for (var j = i + 1; j < lines.length; j++) {
      var u2 = lines[j].trim();
      if (!u2) continue;
      if (u2.charAt(0) === "#") continue;
      uri = u2;
      break;
    }
    if (!uri) continue;
    vars.push({ label: jtb_labelOf(h), url: jtb_resolveVariantUrl(masterUrl, uri), h: h });
  }
  vars.sort(function (a, b) { return b.h - a.h; });
  var seen = {};
  var dedup = [];
  for (var k = 0; k < vars.length; k++) {
    if (seen[vars[k].label]) continue;
    seen[vars[k].label] = true;
    dedup.push(vars[k]);
  }
  return dedup;
}

// 单个 VidHide embed -> {tiers, master}：每轮重取 embed 页现铸新 token、
// 再取新 master，最多 3 轮；任一轮取到播单即解析档位；3 轮全败仍回最后一轮
// 的 master 地址（调用方把 master 本身交给播放器直取，不丢弃）。
// 根因（2026-11-29 实测）：VidHide token 绑取 embed 页的出口 IP，同一 token
// 换 IP 重取恒 403；重取 embed 即现铸只认本次出口的新 token。

function jtb_embedHeaders(embed) {
  if (!embed) return jtb_playHeaders();
  var om = String(embed).match(/^(https?:\/\/[^\/]+)/);
  return { "User-Agent": jtb_UA, "Referer": embed, "Origin": om ? om[1] : "" };
}

async function jtb_fetchMasterRace(cands, embed) {
  var tries = cands.map(function (u) {
    return (async function () {
      try {
        var res = await Widget.http.get(u, { headers: jtb_embedHeaders(embed), timeout: 8000 });
        var body = res && res.data != null ? String(res.data) : "";
        return body.indexOf("#EXTM3U") >= 0 ? { url: u, text: body } : null;
      } catch (e) { return null; }
    })();
  });
  var settled = await Promise.all(tries.map(function (p) { return Promise.resolve(p).then(function (v) { return v; }).catch(function () { return null; }); }));
  for (var i = 0; i < settled.length; i++) if (settled[i]) return settled[i];
  return null;
}

async function jtb_resolveFromEmbed(embed, referer) {
  var out = { tiers: [], master: "" };
  try {
    for (var a = 0; a < 2; a++) {
      var fr = await jtb_fetchFinal(embed, referer);
      var html = fr.body;
      var fembed = fr.finalUrl || embed;
      if (!html) continue;
      var up = jtb_unpackPacked(html);
      if (!up) continue;
      var master = jtb_masterFromUnpacked(up, fembed);
      if (!master) continue;
      out.master = master;
      out.embed = fembed;
      var cands = [master];
      var m3 = up.match(/"hls3"\s*:\s*"([^"]+)"/);
      var m4 = up.match(/"hls4"\s*:\s*"([^"]+)"/);
      var m2 = up.match(/"hls2"\s*:\s*"([^"]+)"/);
      [m3, m4, m2].forEach(function (mm) {
        if (mm && mm[1]) {
          var u = mm[1].replace(/\\\//g, "/").replace(/\\u0026/g, "&");
          if (!/^https?:\/\//i.test(u)) {
            var om = String(fembed).match(/^(https?:\/\/[^\/]+)/);
            u = om ? om[1] + (u.charAt(0) === "/" ? u : "/" + u) : u;
          }
          if (cands.indexOf(u) < 0) cands.push(u);
        }
      });
      out.cands = cands;
      var got = await jtb_fetchMasterRace(cands, fembed);
      if (got) {
        out.master = got.url;
        out.tiers = jtb_parseVariants(got.text, got.url);
        break;
      }
    }
  } catch (e) {}
  return out;
}

// 详情页 -> {tiers, master, embed}；失败返回空档位 + 首个 embed。
// 注意：拿到 master 即停（即使 tiers 为空——master 本身可交给播放器直取）。

async function jtb_resolveTiers(durl) {
  var res = { tiers: [], master: "", embed: "" };
  try {
    var html = await jtb_fetchText(durl);
    if (!html) return res;
    var lm = html.match(/id="links" value="([^"]+)"/);
    if (!lm) return res;
    var linksVal = lm[1];
    var btnM = html.match(/class="btn btn-server[^"]*"/g);
    var nBtn = btnM ? btnM.length : 0;
    var nParts = linksVal.split(",,").length;
    var n = Math.max(nBtn, nParts, 1);
    var embeds = [];
    var optJobs = [];
    for (var opt = 1; opt <= n; opt++) {
      optJobs.push((async function (o) {
        try {
          var body = "links=" + encodeURIComponent(linksVal) + "&option=" + o;
          var r = jtb_t(await jtb_postForm(jtb_BASE + "/get_link.php", body, durl));
          return /^https?:\/\//i.test(r) ? r : "";
        } catch (e) { return ""; }
      })(opt));
    }
    var optRes = await Promise.all(optJobs.map(function (p) { return Promise.resolve(p).then(function (v) { return v; }).catch(function () { return ""; }); }));
    optRes.forEach(function (e) { if (e && embeds.indexOf(e) < 0) embeds.push(e); });
    if (embeds.length) res.embed = embeds[0];
    var resJobs = embeds.map(function (e) { return jtb_resolveFromEmbed(e, durl); });
    var resAll = await Promise.all(resJobs.map(function (p) { return Promise.resolve(p).then(function (v) { return v; }).catch(function () { return null; }); }));
    for (var ri = 0; ri < resAll.length; ri++) {
      if (resAll[ri] && resAll[ri].master) { res.tiers = resAll[ri].tiers; res.master = resAll[ri].master; res.cands = resAll[ri].cands || [resAll[ri].master]; res.embed = resAll[ri].embed || embeds[ri]; break; }
    }
  } catch (e) {}
  return res;
}

// 运行时把卡片对象直接传给 loadDetail/loadResource；String(对象) 得
// "[object Object]"，入口必须先解包（1.0.0 缺这一步，对象入参必坏）。

function jtb_unwrapLink(arg) {
  if (arg == null) return "";
  if (typeof arg === "string") return arg;
  if (typeof arg === "object") {
    return arg.link || arg.url || arg.id || "";
  }
  return String(arg);
}


function jtb_durlOf(link) {
  var s = jtb_t(jtb_unwrapLink(link));
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return jtb_BASE + s;
  return jtb_BASE + "/" + s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 取该分类的全部影片，取不到则 search 回落）。
// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 实测修正（2026-11-25，真站页验证）：详情页 information 区 Actors/Categories/
// Genres/Makers 四块是唯一真实来源；Actors 与 Makers 各有英文+日文双份链接
// （同一人/同一片商，如 Honjo Suzu 与 本庄鈴），只保留英文 slug 一份；
// Categories 里 November 2026 是月度归档、不是分类，已过滤；Labels 块是
// 杂项（片商重复、sodstar、本片番号本身），已排除 /label/ 链接。演员页实测干净
// （Honjo Suzu 页 21 部含本片 START-671；Esthetician 分类页 22 部，两页仅重叠本片）。

var jtb_TAX_HOST_OVERRIDE = "";

var jtb_TAX_BASE = jtb_BASE;

var jtb_TAX_ACTRESS_RE = /\/(actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)\//i;

var jtb_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|category|makers?|channels?)\//i;

var jtb_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|category|actress(es)?|actors?|pornstars?|stars?|models?|makers?|channels?|labels?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

var jtb_TAX_MONTH_ARCHIVE_RE = /^(january|february|march|april|may|june|july|august|september|october|november|december)-\d{4}$/i;

function jtb_taxAbs(href) {
  var s = String(href || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  var base = jtb_TAX_HOST_OVERRIDE || jtb_TAX_BASE;
  base = String(base || "").replace(/\/+$/, "");
  if (s.charAt(0) === "/") return base + s;
  return base + "/" + s;
}

function jtb_taxSlugOf(abs, isActress) {
  var path = String(abs || "").split("?")[0].split("#")[0];
  var vm = path.match(/\/(vodtype|vodshow)\/(\d+)/i);
  if (vm) return vm[2];
  var parts = path.replace(/^https?:\/\/[^/]+\//, "").split("/");
  var segs = [];
  for (var i = 0; i < parts.length; i++) { if (parts[i]) segs.push(parts[i]); }
  while (segs.length > 1 && (/^\d+\.html$/i.test(segs[segs.length - 1]) || segs[segs.length - 1] === "page")) segs.pop();
  while (segs.length > 1 && /^\d+$/.test(segs[segs.length - 1])) {
    var prevSeg = segs[segs.length - 2];
    if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(prevSeg)) break;
    segs.pop();
  }
  for (var j = 0; j < segs.length; j++) {
    if (/_(category|makersr)$/i.test(segs[j]) && segs[j + 2]) return segs[j + 2];
  }
  if (!segs.length) return "";
  var last = segs[segs.length - 1];
  if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(last)) return "";
  return last;
}


function jtb_taxIsBareName(s) {
  s = String(s || "");
  if (!s) return false;
  if (s.indexOf("http") === 0 || s.indexOf("/") >= 0) return false;
  if (s.indexOf("actor:") === 0 || s.indexOf("tag:") === 0 || s.indexOf("g:") === 0) return false;
  if (/^\d+$/.test(s)) return false;
  if (/^[A-Za-z0-9]+-\d+$/.test(s)) return false;
  if (/\s/.test(s)) return true;
  if (/[^\x00-\x7F]/.test(s)) return true;
  if (/^[A-Za-z]{3,}$/.test(s)) return true;
  return false;
}

function jtb_taxSlugifyName(name) {
  var s = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s;
}

function jtb_taxRealWorks(list) {
  var out = [];
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    var w = arr[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty") out.push(w);
  }
  return out;
}


function jtb_taxDecodeSeg(seg) {
  try { return decodeURIComponent(seg); } catch (e) { return seg; }
}

function jtb_extractTaxonomyFromHtml(html, hostOverride) {
  if (hostOverride) jtb_TAX_HOST_OVERRIDE = hostOverride;
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var asciiActorSeen = false;
  var asciiMakerSeen = false;
  var baseHost = String(jtb_TAX_HOST_OVERRIDE || jtb_TAX_BASE || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jtb_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jtb_taxAbs(href).split(" ").join("%20");
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var isA = jtb_TAX_ACTRESS_RE.test(abs);
    var isG = !isA && jtb_TAX_GENRE_RE.test(abs);
    if (!isA && !isG) continue;
    var seg = jtb_taxSlugOf(abs, isA);
    if (!seg) continue;
    var dec = jtb_taxDecodeSeg(seg);
    var isCjk = /[^\x00-\x7F]/.test(dec);
    if (isG && jtb_TAX_MONTH_ARCHIVE_RE.test(dec)) continue;
    if (isA) {
      if (isCjk && asciiActorSeen) continue;
      if (!isCjk) asciiActorSeen = true;
      if (seenP[abs]) continue;
      seenP[abs] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else {
      if (abs.indexOf("/maker/") >= 0) {
        if (isCjk && asciiMakerSeen) continue;
        if (!isCjk) asciiMakerSeen = true;
      }
      if (seenG[abs]) continue;
      seenG[abs] = 1;
      genreItems.push({ id: abs, title: name, link: abs });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}

function jtb_taxNameFromUrl(url) {
  var s = String(url || "");
  if (s.indexOf("actor:") === 0) return s.slice(6);
  if (s.indexOf("tag:") === 0) return s.slice(4);
  if (s.indexOf("g:") === 0) return s.slice(2);
  var seg = jtb_taxSlugOf(s, false);
  var name = seg;
  try { name = decodeURIComponent(seg); } catch (e) { name = seg; }
  return String(name || "").replace(/\+/g, " ").trim();
}

function jtb_taxPathOf(u) {
  var p = String(u || "").replace(/^https?:\/\/[^/]+\//, "");
  if (p.charAt(0) === "/") p = p.slice(1);
  return p;
}

async function jtb_taxPrimaryWorks(url, name, isActress) {
  var p = jtb_taxPathOf(url).replace(/\/page\/\d+\/?$/i, "").replace(/\/+$/, "");
  try { return await jtb_loadList({ path: p, page: 1 }); } catch (e) { return []; }
}

async function jtb_taxWorksForName(name) {
  var slug = jtb_taxSlugifyName(name);
  if (slug) {
    try { var w = await jtb_loadList({ path: "actor/" + slug, page: 1 }); if (jtb_taxRealWorks(w).length) return { works: w, isActress: true }; } catch (e) {}
    try { var g = await jtb_loadList({ path: "genre/" + slug, page: 1 }); if (jtb_taxRealWorks(g).length) return { works: g, isActress: false }; } catch (e2) {}
  }
  try { var sw = await jtb_search({ keyword: name }); return { works: sw || [], isActress: true }; } catch (e3) { return { works: [], isActress: true }; }
}

async function jtb_taxRouteDetail(url, isActress, niceTitle) {
  var name = niceTitle || jtb_taxNameFromUrl(url);
  if (jtb_taxIsBareName(url)) {
    var br = null;
    try { br = await jtb_taxWorksForName(String(url)); } catch (e) { br = null; }
    var bw = (br && br.works) || [];
    var breal = jtb_taxRealWorks(bw);
    if (!breal.length) return null;
    var bisA = !!(br && br.isActress);
    return { id: url, type: "detail", mediaType: "movie", title: name || (bisA ? "演员" : "分类"), link: url, description: (bisA ? "演员" : "分类") + " · 共 " + breal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: breal };
  }
  var works = [];
  try { works = await jtb_taxPrimaryWorks(url, name, isActress) || []; } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jtb_taxRealWorks(works);
  if (!real.length) {
    try { var sw = await jtb_search({ keyword: name }); if (Array.isArray(sw)) works = sw; } catch (e2) {}
    real = jtb_taxRealWorks(works);
  }
  return { id: url, type: "detail", mediaType: "movie", title: name || (isActress ? "演员" : "分类"), link: url, description: (isActress ? "演员" : "分类") + " · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}



async function jtb_loadDetail(link) {
  try {
    var raw0 = jtb_unwrapLink(link);
    var inTitle0 = (link && typeof link === "object") ? String(link.title || link.name || "") : "";
    if (jtb_taxIsBareName(raw0)) { try { var bd0 = await jtb_taxRouteDetail(raw0, false, inTitle0); if (bd0) return bd0; } catch (e) {} }
    var durl = jtb_durlOf(link);
    var at0 = durl.indexOf("@@");
    if (at0 > 0) durl = durl.slice(0, at0);
    if (jtb_TAX_ACTRESS_RE.test(durl) || jtb_TAX_GENRE_RE.test(durl) || durl.indexOf("actor:") === 0 || durl.indexOf("tag:") === 0) { return await jtb_taxRouteDetail(durl, jtb_TAX_ACTRESS_RE.test(durl) || durl.indexOf("actor:") === 0, inTitle0); }
    var html = await jtb_fetchText(durl);
    if (!html) {
      return { id: durl, type: "url", title: "加载失败", description: "详情页拉取失败", link: durl };
    }
    var titleM = html.match(/<title>([^<]*)<\/title>/);
    var name = titleM ? jtb_decodeEntities(titleM[1]).trim() : jtb_slugCode(durl);
    var picM = html.match(/<div class="information[\s\S]{0,2000}?<img[^>]*src="([^"]+)"/);
    var pic = picM ? picM[1] : "";
    var durM = html.match(/<span>(\d+)\s*Min\.<\/span>/);
    var dateM = html.match(/<b>([A-Z][a-z]{2}\. \d{1,2}, \d{4})<\/b>/);
    var remarks = (durM ? durM[1] + " Min." : "") + (dateM ? ((durM ? " " : "") + dateM[1]) : "");

    if (!durl || durl.replace(/\/+$/, "") === jtb_BASE.replace(/\/+$/, "")) return [];
    var res = await jtb_resolveTiers(durl);
    var sEps = [];
    var items = [];
    if (res.tiers.length) {
      for (var i = 0; i < res.tiers.length; i++) {
        var lab = res.tiers[i].label;
        var u = res.tiers[i].url;
        sEps.push({ title: lab, videoUrl: u, episodeNumber: i + 1 });
        items.push({ id: durl + "@@" + lab, type: "url", title: name + " " + lab, name: lab, mediaType: "movie", seasonNumber: 1, episodeNumber: i + 1, videoUrl: u, link: durl, posterPath: pic, coverUrl: pic, playerType: "system" });
      }
    } else if (res.master) {
      // master 已拿到但播单取不到（VidHide token 绑取嵌页那次请求的 IP，
      // 模块侧取 master 常 403）：把 master 本身交给播放器直取，不要丢掉它。
      sEps.push({ title: "自适应", videoUrl: res.master, episodeNumber: 1 });
      items.push({ id: durl + "@@auto", type: "url", title: name + " 自适应", name: "自适应", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: res.master, link: durl, posterPath: pic, coverUrl: pic, playerType: "system" });
    } else {
      // 连 master 都拿不到：站内嗅探回落（videoUrl 为详情页，app 行）。
      // 绝不把嵌页地址当可播集交出去（嵌页是 HTML 播放器页，不是视频流）。
      sEps.push({ title: "站内播放", videoUrl: durl, episodeNumber: 1 });
      items.push({ id: durl, type: "url", title: name + " 站内播放", name: "站内播放", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: durl, link: durl, posterPath: pic, coverUrl: pic, playerType: "app" });
    }
    var tax = jtb_extractTaxonomyFromHtml(html);
    var ret = {
      id: durl,
      type: "detail",
      title: name,
      link: durl,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      description: remarks,
      customHeaders: jtb_playHeaders(),
      episodes: [{ name: "播放", id: durl, link: durl }],
      seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }],
      episodeItems: items
    };
    if (tax.peoples.length) ret.peoples = tax.peoples;
    if (tax.genreItems.length) ret.genreItems = tax.genreItems;
    return ret;
  } catch (e) {
    return { id: String(jtb_unwrapLink(link) || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// 播放源解析（stream 模块，回落用）：点播时新鲜重解，取不到档位时给
// master 自适应行或站内嗅探行；全程 try/catch，永不抛错、永不回 []。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jtb_subExtractCode(text) {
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

function jtb_avdbTierOf(name) {
  var jtb_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jtb_t)) return 1;
  return 0;
}

function jtb_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jtb_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jtb_unwrapLink === "function") ? jtb_unwrapLink(params) : "";
    if (lk) {
      var c2 = jtb_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jtb_avdbRowsFromDetail(dd) {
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

function jtb_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = [];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javtubs.com"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jtb_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jtb_avdbIsOwnStreamHost(u);
}

function jtb_avdbRawLinkOf(params) {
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

function jtb_avdbIsOwnLink(raw) {
  if (jtb_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jtb_avdbIsOwnStreamHost(raw);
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

async function jtb_loadResourceWrap(params) {
  var rawLink = jtb_avdbRawLinkOf(params);
  if (rawLink && jtb_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jtb_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jtb_codeFromParams(params);
    if (!code) return [];
    var hits = await jtb_search({ keyword: code, page: 1 });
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
      var cc = jtb_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      // 只认番号精确匹配，标题含番号字样不算（防假番号回错片）
    }
    if (!target) return [];
    var rows = [];
    try {
      var rr = await jtb_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await jtb_loadDetail(target);
        rows = jtb_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return jtb_avdbTierOf(b.name) - jtb_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jtb_loadResource(params) {
  var rows = await jtb_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jtb_avdbRawLinkOf(params);
    if (jtb_avdbIsBareForeignStream(rawLink)) {
      var o = await jtb_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jtb_loadResourceOrig(params) {
  params = params || {};
  var durl = "";
  try {
    var raw = "";
    if (params && typeof params.id === "string" && params.id.indexOf("@@") >= 0) {
      raw = params.id;
    } else {
      raw = jtb_unwrapLink(params);
    }
    var want = "";
    durl = jtb_durlOf(raw);
    var at = durl.indexOf("@@");
    if (at > 0) { want = durl.slice(at + 2); durl = durl.slice(0, at); }
    var res = await jtb_resolveTiers(durl);
    var out = [];
    if (res.tiers.length) {
      for (var i = 0; i < res.tiers.length; i++) {
        if (want && want !== "auto" && res.tiers[i].label !== want) continue;
        out.push({ name: res.tiers[i].label, url: res.tiers[i].url, playerType: "system", customHeaders: jtb_embedHeaders(res.embed) });
      }
      if (out.length) return out;
      out.push({ name: res.tiers[0].label, url: res.tiers[0].url, playerType: "system", customHeaders: jtb_embedHeaders(res.embed) });
      return out;
    }
    if (res.master) {
      var cands = (res.cands && res.cands.length) ? res.cands : [res.master];
      var rows = [];
      for (var ci = 0; ci < cands.length; ci++) {
        var tag = /hls2/.test(cands[ci]) ? "自适应·hls2" : (/hls4/.test(cands[ci]) ? "自适应·hls4" : "自适应");
        rows.push({ name: tag, url: cands[ci], playerType: "system", customHeaders: jtb_embedHeaders(res.embed) });
      }
      return rows;
    }
    return [{ name: "站内播放", url: durl, playerType: "app", customHeaders: jtb_playHeaders() }];
  } catch (e) {
    if (durl) return [{ name: "站内播放", url: durl, playerType: "app", customHeaders: jtb_playHeaders() }];
    return [];
  }
}


var opl_SITE = "https://openload.mov";

var opl_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var opl_UA_DESK = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";


var opl_PATHS = {
  latest: "",
  mosaic: "/%e3%83%a2%e3%82%b6%e3%82%a4%e3%82%af%e9%99%a4%e5%8e%bb",
  av: "/av",
  uncensored: "/uncensored",
  amav: "/amav",
  amateur: "/amateur",
  vr: "/vr",
  soaring: "/soaring",
  popularity: "/popularity"
};


function opl_t(v) {
  return String(v == null ? "" : v).trim();
}


function opl_clean(s) {
  return opl_t(s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
}


function opl_hostOf(url) {
  var m = String(url || "").match(/^https?:\/\/([^\/]+)/i);
  return m ? m[1].toLowerCase() : "";
}

// 取数头：与猫源蜘蛛及包内已验模块同款（UA + Referer + Accept + Accept-Language）

function opl_pageHeaders(referer, ua) {
  return { "User-Agent": ua || opl_UA, "Referer": referer || (opl_SITE + "/"), "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8" };
}
// 状态码双字段兼容：REX 运行时回 statusCode（无 status 字段）；旧写法
// res.status !== 200 恒成立，好内容全被丢弃——1.0.0 列表全空即此根因。
// 只认 body：body 非空即成功；status/statusCode 明确为 4xx/5xx 才判失败。

function opl_statusOf(res) {
  if (!res) return 0;
  if (res.status != null) return res.status;
  if (res.statusCode != null) return res.statusCode;
  return 0;
}

function opl_bodyOf(res) {
  if (!res || res.data == null) return "";
  return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
}

async function opl_getText(url, referer, ua) {
  for (var attempt = 0; attempt < 3; attempt++) {
    try {
      var res = await Widget.http.get(url, { headers: opl_pageHeaders(referer, ua) });
      var st = opl_statusOf(res);
      var body = opl_bodyOf(res);
      if (st >= 400) continue;
      if (body) return body;
    } catch (e) { /* retry */ }
  }
  return "";
}


async function opl_getJson(url, referer, ua) {
  var body = await opl_getText(url, referer, ua);
  if (!body || typeof body !== "string") return null;
  try { return JSON.parse(body); } catch (e) { return null; }
}

// 带状态码的单次取数（死线判定用：404 = 文件已删，丢弃该线路；
// 其他 4xx/5xx 或网络失败不断言死活，留嗅探行）

async function opl_fetchStatus(url, referer) {
  for (var attempt = 0; attempt < 3; attempt++) {
    try {
      var res = await Widget.http.get(url, { headers: opl_pageHeaders(referer), timeout: 15000 });
      var st = opl_statusOf(res);
      var body = opl_bodyOf(res);
      if (st === 404) return { status: 404, body: "" };
      if (st >= 400) continue;
      if (body) return { status: st || 200, body: body };
    } catch (e) { /* retry */ }
  }
  return { status: 0, body: "" };
}

// ---------- Dean Edwards packer 纯 JS 解包器（无 eval） ----------
// 详情页与 StreamHG 系 embed 页两种变体都支持；8 个实采样本与 node eval 输出逐字节一致。

function opl_jsUnescape(s) {
  var out = "";
  var i = 0;
  while (i < s.length) {
    var c = s.charAt(i);
    if (c === "\\" && i + 1 < s.length) {
      var n = s.charAt(i + 1);
      if (n === "'") { out += "'"; i += 2; }
      else if (n === "\\") { out += "\\"; i += 2; }
      else if (n === "n") { out += "\n"; i += 2; }
      else if (n === "r") { out += "\r"; i += 2; }
      else if (n === "t") { out += "\t"; i += 2; }
      else if (n === "x" && i + 3 < s.length) { out += String.fromCharCode(parseInt(s.substr(i + 2, 2), 16)); i += 4; }
      else if (n === "u" && i + 5 < s.length) { out += String.fromCharCode(parseInt(s.substr(i + 2, 4), 16)); i += 6; }
      else { out += n; i += 2; }
    } else { out += c; i++; }
  }
  return out;
}


function opl_olEncode(x, base) {
  var s = "";
  var v = x;
  do {
    var d = v % base;
    s = (d > 35 ? String.fromCharCode(d + 29) : d.toString(36)) + s;
    v = parseInt(v / base, 10);
  } while (v > 0);
  return s;
}


function opl_olUnpack(packed) {
  if (!packed) return "";
  var m = packed.match(/\}\('((?:\\'|[^'])*)',(\d+),(\d+),'((?:\\'|[^'])*)'\.split\('\|'\)(?:,0,\{\})?\)\)/);
  if (!m) return "";
  var payload = opl_jsUnescape(m[1]);
  var base = parseInt(m[2], 10);
  var count = parseInt(m[3], 10);
  var keys = m[4].split("|");
  var i, c;
  if (packed.indexOf("d[e(c)]=k[c]") >= 0) {
    var d = {};
    for (i = 0; i < count; i++) d[opl_olEncode(i, base)] = keys[i] || opl_olEncode(i, base);
    return payload.replace(/\b\w+\b/g, function (w) { return d[w] !== undefined ? d[w] : w; });
  }
  var p = payload;
  for (c = count - 1; c >= 0; c--) {
    if (keys[c]) p = p.replace(new RegExp("\\b" + c.toString(base) + "\\b", "g"), keys[c]);
  }
  return p;
}

// 2026-11-15 实测死线路：asianclub.tv 已停放（域名出售页），vidoza.net embed 404

function opl_isDeadEmbed(url) {
  var h = opl_hostOf(url);
  return h === "asianclub.tv" || h === "vidoza.net" || h === "streamsb.net";
}


function opl_isHgHost(h) {
  return h === "iplayerhls.com" || h === "callistanise.com" || h === "minochinos.com" ||
    h === "streamhide.to" || h === "likessb.com" || h === "sbstream.net";
}

// embed 页 qualityLabels 取最高档（urlset 母带如 {"3102":"1080p","1653":"720p","776":"480p"}
// 即一档含多变体，播单内由播放器自选，行名标最高档，不拆行、不编造）

function opl_qualityFromLabels(up) {
  var m = up.match(/qualityLabels['"]?\s*:\s*\{([^}]*)\}/);
  if (!m) return "";
  var best = 0;
  var bestLabel = "";
  var re = /"(\d+)"\s*:\s*"([^"]+)"/g;
  var mm;
  while ((mm = re.exec(m[1])) !== null) {
    var v = parseInt(mm[1], 10) || 0;
    if (v >= best) { best = v; bestLabel = mm[2]; }
  }
  return bestLabel;
}

// StreamHG 系：embed 页混淆脚本里取 links.hls2 签名 master（首选），hls3 次之，hls4 最后
// 404 返回 "DEAD"（文件已删）；取不到正文返回 { url: "", quality: "" }（不断言死活）

function opl_variantsOfMasterOl(text, masterUrl) {
  var out = [];
  var lines = String(text || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(/#EXT-X-STREAM-INF:.*RESOLUTION=\d+x(\d+)/);
    if (!m) continue;
    var uri = (lines[i + 1] || "").trim();
    if (!uri) continue;
    var abs = uri;
    if (!/^https?:\/\//i.test(abs)) {
      var om = String(masterUrl || "").match(/^(https?:\/\/[^\/]+)/);
      var dir = String(masterUrl || "").split("?")[0].replace(/[^/]*$/, "");
      abs = abs.charAt(0) === "/" ? ((om ? om[1] : "") + abs) : (dir + abs);
    }
    out.push({ h: parseInt(m[1], 10) || 0, url: abs });
  }
  out.sort(function (a, b) { return b.h - a.h; });
  return out;
}

async function opl_resolveHg(embed) {
  try {
    var f = await opl_fetchStatus(embed, embed);
    if (f.status === 404) return "DEAD";
    var html = f.body;
    if (!html) return { url: "", quality: "" };
    // 删片页回 200 + 文字（"File is no longer available as it expired or has been deleted."）
    if (/no longer available|has been deleted|file not found|video not found|this video (has been )?deleted/i.test(html)) return "DEAD";
    var re = /eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\)(?:,0,\{\})?\)\)/g;
    var m;
    while ((m = re.exec(html)) !== null) {
      var up = opl_olUnpack(m[0]);
      if (!up || up.indexOf("hls2") < 0) continue;
      var hls2 = (up.match(/"hls2"\s*:\s*"([^"]+)"/) || [])[1] || "";
      var hls3 = (up.match(/"hls3"\s*:\s*"([^"]+)"/) || [])[1] || "";
      var hls4 = (up.match(/"hls4"\s*:\s*"([^"]+)"/) || [])[1] || "";
      var q = opl_qualityFromLabels(up);
      var om = embed.match(/^https?:\/\/[^\/]+/);
      var cands = [];
      if (hls3) cands.push(hls3);
      if (hls2 && hls2 !== hls3) cands.push(hls2);
      if (hls4) cands.push(hls4.indexOf("http") === 0 ? hls4 : ((om ? om[0] : "") + hls4));
      for (var ci = 0; ci < cands.length; ci++) {
        var mu = cands[ci];
        try {
          var mr = await Widget.http.get(mu, { headers: { "User-Agent": opl_UA, "Referer": embed, "Origin": om ? om[0] : "" }, timeout: 10000 });
          var mt = opl_bodyOf(mr);
          if (mt && mt.indexOf("#EXTM3U") >= 0) {
            var vars = opl_variantsOfMasterOl(mt, mu);
            if (vars.length > 1) {
              var hi = vars.filter(function (v) { return v.h >= 720; });
              var use = hi.length ? hi : vars;
              return { url: use[0].url, quality: q, variants: use };
            }
            return { url: mu, quality: q };
          }
        } catch (e2) { /* 试下一候选 */ }
      }
      if (cands.length) return { url: cands[0], quality: q };
    }
  } catch (e) { /* fall through */ }
  return { url: "", quality: "" };
}

// streamtape：robotlink 拼 get_video（token 与请求 IP 绑定，详情时在手机侧现取）
// 404 返回 "DEAD"（文件已删）；取不到正文返回 ""（不断言死活）

async function opl_resolveStreamtape(embed) {
  try {
    var f = await opl_fetchStatus(embed, embed);
    if (f.status === 404) return "DEAD";
    var html = f.body;
    if (!html) return "";
    if (/no longer available|has been deleted|file not found|video not found|this video (has been )?deleted/i.test(html)) return "DEAD";
    var m = html.match(/get_video\?id=([^']*)'\s*\+\s*\('([^']*)'\)((?:\.substring\(\d+\))*)?/);
    if (m) {
      var tail = m[2];
      var subs = (m[3] || "").match(/substring\((\d+)\)/g) || [];
      var i;
      for (i = 0; i < subs.length; i++) {
        var n = parseInt((subs[i].match(/(\d+)/) || [])[1] || "0", 10) || 0;
        tail = tail.substring(n);
      }
      return "https://streamtape.com/get_video?id=" + m[1] + tail;
    }
    var m2 = html.match(/get_video\?id=([A-Za-z0-9]+)&expires=(\d+)&ip=([^"'\s&<>]+)&token=([^"'\s&<>]+)/);
    if (m2) return "https://streamtape.com/get_video?id=" + m2[1] + "&expires=" + m2[2] + "&ip=" + m2[3] + "&token=" + m2[4];
  } catch (e) { /* fall through */ }
  return "";
}

// vsembed 下载 API（猫源 v3 同款）：/api/download/tiers?s=<id> 回真实档位；
// /api/download/get?s=<id>&t=<档位> 302 到直链 MP4——播放器自会跟 302，
// 模块直接把 get 地址当 videoUrl 交播放器，不在模块内跟跳转（避免把整片 MP4 缓冲进沙箱）。

function opl_vsIdOf(embed) {
  var parts = String(embed || "").split("/").filter(function (x) { return !!x; });
  return parts.length ? parts[parts.length - 1] : "";
}

function opl_vsGetUrl(embed, tier) {
  return "https://vsembed.com/api/download/get?s=" + encodeURIComponent(opl_vsIdOf(embed)) + "&t=" + encodeURIComponent(tier);
}

async function opl_vsTiers(embed) {
  try {
    var id = opl_vsIdOf(embed);
    if (!id) return [];
    var res = await Widget.http.get("https://vsembed.com/api/download/tiers?s=" + encodeURIComponent(id), { headers: { "User-Agent": opl_UA, "Accept": "application/json", "Referer": embed } });
    var body = opl_bodyOf(res);
    if (!body) return [];
    var j = JSON.parse(body);
    var tiers = (j && j.data && j.data.tiers) || [];
    var out = [];
    for (var i = 0; i < tiers.length; i++) {
      var f = tiers[i] && tiers[i].file;
      if (f && /^\d+p$/.test(String(f))) out.push(String(f));
    }
    return out;
  } catch (e) { return []; }
}

// embed -> { kind: "hls" | "mp4" | "sniff" | "dead", url: string, quality: string }

async function opl_resolveEmbed(embed) {
  var h = opl_hostOf(embed);
  if (!h) return { kind: "sniff", url: embed, quality: "" };
  try {
    if (opl_isHgHost(h)) {
      var u = await opl_resolveHg(embed);
      if (u === "DEAD") return { kind: "dead", url: embed, quality: "" };
      if (u && u.url) return { kind: "hls", url: u.url, quality: u.quality || "", variants: u.variants || null };
    } else if (h === "streamtape.com") {
      var u2 = await opl_resolveStreamtape(embed);
      if (u2 === "DEAD") return { kind: "dead", url: embed, quality: "" };
      if (u2) return { kind: "mp4", url: u2, quality: "" };
    }
  } catch (e) { /* fall through to sniff */ }
  return { kind: "sniff", url: embed, quality: "" };
}


function opl_parseList(html) {
  var list = [];
  if (!html) return list;
  var re = /<a href="(https:\/\/openload\.mov\/[^"]*?\/op-\d+\/)"[^>]*>\s*<div class="post-list-image">\s*<img src="([^"]+)"[^>]*?alt="([^"]*)"[^>]*>(?:\s*<div[^>]*>\s*<\/div>)?\s*<\/div>\s*<span>([\s\S]*?)<\/span>\s*(?:<div class="post-list-time">([^<]*)<\/div>)?/g;
  var m;
  var seen = {};
  while ((m = re.exec(html)) !== null) {
    var url = m[1];
    if (seen[url]) continue;
    seen[url] = 1;
    var title = opl_clean(m[4] || m[3] || "");
    if (!title) continue;
    var pic = m[2] || "";
    var link = url;
    list.push({
      id: link,
      type: "url",
      title: title,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: link,
      description: opl_t(m[5] || ""),
      mediaType: "movie"
    });
  }
  return list;
}

// WP 分类 id（2026-11-16 实测 /wp-json/wp/v2/categories）：mosaic 18368、av 2、
// uncensored 4、amav 1、amateur 3、vr 18499；最新不带 categories 参数。
// 标签 / 急上昇 / 人気无 REST 对应，不走兜底。

var opl_CAT_IDS = { mosaic: 18368, av: 2, uncensored: 4, amav: 1, amateur: 3, vr: 18499 };

function opl_parseRestPosts(posts) {
  var list = [];
  if (!posts || !posts.length) return list;
  for (var i = 0; i < posts.length; i++) {
    var p = posts[i];
    var link = (p && p.link) || "";
    var title = opl_clean((p && p.title && p.title.rendered) || "");
    if (!link || !title) continue;
    list.push({ id: link, type: "url", title: title, posterPath: "", coverUrl: "", backdropPath: "", link: link, description: ((p && p.date) || "").slice(0, 10), mediaType: "movie" });
  }
  return list;
}
// HTML 取不到内容时的 WP REST 兜底；iPhone UA 不行再试桌面 UA（REST 对 iPhone UA 间歇 403 是已知坑）

async function opl_restList(zone, page) {
  var catId = opl_CAT_IDS[zone];
  if (zone !== "latest" && catId == null) return [];
  var base = opl_SITE + "/wp-json/wp/v2/posts?per_page=20&page=" + page + (zone === "latest" ? "" : "&categories=" + catId);
  var posts = await opl_getJson(base, opl_SITE + "/");
  if (!posts || !posts.length) posts = await opl_getJson(base, opl_SITE + "/", opl_UA_DESK);
  var list = opl_parseRestPosts(posts);
  if (!list.length) return list;
  // 封面逐条取详情页 data-thumb 补（只补前 8 条，3 并发，与 search 同款）
  var thumbList = list.slice(0, 8);
  var thumbIdx = 0;
  var thumbWorker = function () {
    if (thumbIdx >= thumbList.length) return Promise.resolve();
    var item = thumbList[thumbIdx++];
    return opl_getText(item.link, item.link).then(function (html) {
      var m = html.match(/data-thumb="([^"]+)"/);
      if (m) { item.posterPath = m[1]; item.coverUrl = m[1]; item.backdropPath = m[1]; }
      return thumbWorker();
    }).catch(function () { return thumbWorker(); });
  };
  try { await Promise.all([thumbWorker(), thumbWorker(), thumbWorker()]); } catch (e) { /* 封面失败不影响列表 */ }
  return list;
}


function opl_emptyItem(msg) {
  return [{ id: "empty", type: "url", title: msg || "没有找到相关内容" }];
}


async function opl_loadList(params) {
  params = params || {};
  var zone = opl_t(params.zone || "latest");
  var tag = opl_t(params.sub || params.tag || "");
  if (tag) zone = "tag";
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var url = "";
  try {
    if (zone === "tag") {
      url = opl_SITE + "/tag/" + tag + (page > 1 ? "/page/" + page + "/" : "/");
    } else if (zone === "soaring" || zone === "popularity") {
      url = opl_SITE + (opl_PATHS[zone] || "") + "/";
    } else {
      var path = opl_PATHS[zone];
      if (path == null) return opl_emptyItem("未知的分类");
      url = opl_SITE + path + (page > 1 ? "/page/" + page + "/" : "/");
    }
    var html = await opl_getText(url, opl_SITE + "/");
    if (!html) html = await opl_getText(url, opl_SITE + "/", opl_UA_DESK);
    var list = opl_parseList(html);
    if (list.length) return list;
    var rest = await opl_restList(zone, page);
    if (rest && rest.length) return rest;
    return opl_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}

// 搜索走 WP REST；封面逐条取详情页 data-thumb 补

async function opl_search(params) {
  params = params || {};
  var wd = opl_t(params.keyword || params.wd || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!wd) return opl_emptyItem("请输入关键词");
  try {
    var url = opl_SITE + "/wp-json/wp/v2/posts?search=" + encodeURIComponent(wd) + "&per_page=20&page=" + page;
    var posts = await opl_getJson(url, opl_SITE + "/");
    if (!posts || !posts.length) posts = await opl_getJson(url, opl_SITE + "/", opl_UA_DESK);
    if (!posts || !posts.length) return opl_emptyItem();
    var list = opl_parseRestPosts(posts);
    var i;
    var jobs = [];
    var thumbList = [];
    for (i = 0; i < Math.min(list.length, 8); i++) thumbList.push(list[i]);
    var thumbIdx = 0;
    var thumbWorker = function () {
      if (thumbIdx >= thumbList.length) return Promise.resolve();
      var item = thumbList[thumbIdx++];
      return opl_getText(item.link, item.link).then(function (html) {
        var m = html.match(/data-thumb="([^"]+)"/);
        if (m) {
          item.posterPath = m[1];
          item.coverUrl = m[1];
          item.backdropPath = m[1];
        }
        return thumbWorker();
      }).catch(function () { return thumbWorker(); });
    };
    // 站方对并发敏感（12 并行全 20s 超时），故 3 并发池、只补前 8 条，失败留空
    try { await Promise.all([thumbWorker(), thumbWorker(), thumbWorker()]); } catch (e) { /* 封面失败不影响列表 */ }
    return list.length ? list : opl_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


function opl_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}

// 详情页解析：标题 / 封面 / 各集线路标签 / embed 列表（死线路已滤）

function opl_parseDetail(html) {
  var title = opl_clean(((html.match(/<title>([^<]*)<\/title>/) || [])[1] || "").replace(/\s*-\s*OPENLOAD\.PRO\s*$/, ""));
  var pic = (html.match(/data-thumb="([^"]+)"/) || [])[1] || "";
  var epBlock = (html.match(/<div id="episode">([\s\S]*?)<\/div>/) || [])[1] || "";
  var epNums = (epBlock.match(/<span[^>]*>(\d+)<\/span>/g) || []).length || 1;
  var parts = [];
  var serverRe = /<div id="e(\d+)"[^>]*>([\s\S]*?)<\/div>/g;
  var sm;
  while ((sm = serverRe.exec(html)) !== null) {
    var labels = [];
    var lre = /<span[^>]*>([^<]+)<\/span>/g;
    var lm;
    while ((lm = lre.exec(sm[2])) !== null) labels.push(opl_t(lm[1]));
    if (labels.length) parts.push(labels);
  }
  var embeds = [];
  var re = /eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\)(?:,0,\{\})?\)\)/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var up = opl_olUnpack(m[0]);
    if (up && up.indexOf("<iframe") >= 0) {
      var ire = /<iframe[^>]*src="([^"]+)"/g;
      var im;
      while ((im = ire.exec(up)) !== null) {
        if (!opl_isDeadEmbed(im[1])) embeds.push(im[1]);
      }
      if (embeds.length) break;
    }
  }
  return { title: title, pic: pic, epNums: epNums, parts: parts, embeds: embeds };
}

// 详情：每条线路现解为最终可播地址，直接写进 episodeItem.videoUrl
// ---- AVDB 样式详情：分类小卡片（点按出该分类全部内容）----
// v1.0.4：详情页提取分类链接建成 genreItems；点按分类后 loadDetail 走分类分支返回该分类全部内容。

var opl_TAX_GENRE_RE = /\/(genres?|tags?|category|categor(?:y|ies)|labels?|makers?)\//i;

var opl_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)?|labels?|makers?|all|全部|分类|标签|题材)$/i;


function opl_taxSlugOf(u) {
  var p = String(u || "").replace(/^https?:\/\/[^\/]+/, "").split("?")[0].split("#")[0].split("/").filter(function (s) { return s !== ""; });
  return p.length ? p[p.length - 1] : "";
}


function opl_extractGenreFromHtml(html) {
  var out = [];
  var seen = {};
  var baseHost = String(opl_SITE).replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || opl_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = (/^https?:\/\//i.test(href) ? href : (href.indexOf("//") === 0 ? "https:" + href : (href.charAt(0) === "/" ? String(opl_SITE).replace(/\/+$/, "") + href : String(opl_SITE).replace(/\/+$/, "") + "/" + href)));
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var pth = abs.replace(/^https?:\/\/[^\/]+/, "").split("?")[0].split("#")[0];
    var segs = pth.split("/").filter(function (s) { return s !== ""; });
    var ok = false;
    if (segs.length === 2 && opl_TAX_GENRE_RE.test(abs)) ok = true;
    if (!ok) continue;
    if (seen[abs]) continue;
    seen[abs] = 1;
    out.push({ id: abs, title: name });
    if (out.length >= 20) break;
  }
  return out;
}

async function opl_loadDetail(link) {
  var taxGenres = [];
  try {
    var raw = opl_unwrapLink(link);
    if (!raw) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    // AVDB 样式：点按分类小卡片 → 打开该分类的全部内容。
    if (opl_TAX_GENRE_RE.test(raw)) {
      var taxSlug = opl_taxSlugOf(raw);
      var taxName = taxSlug;
      try { taxName = decodeURIComponent(taxSlug); } catch (e) {}
      var taxWorks = await opl_loadList({ sub: taxSlug, page: 1 });
      if (!Array.isArray(taxWorks)) taxWorks = [];
      var taxReal = taxWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
      return {
        id: raw,
        type: "detail",
        mediaType: "movie",
        title: taxName || "分类",
        link: raw,
        description: "分类 · 共 " + taxReal.length + " 部作品",
        videoUrl: "",
        childItems: [],
        relatedItems: taxReal.length ? taxReal : taxWorks
      };
    }
    var durl = raw.indexOf("http") === 0 ? raw : opl_SITE + raw;
    var html = await opl_getText(durl, durl);
    taxGenres = opl_extractGenreFromHtml(html);
    if (!html) html = await opl_getText(durl, durl, opl_UA_DESK);
    var d = opl_parseDetail(html);
    var name = d.title || durl;
    var pic = d.pic;
    var nParts = Math.max(d.parts.length, 1);
    // 先拼 (part, server, embed) 清单，再并行现解
    var plan = [];
    var ei = 0;
    var pi, si;
    for (pi = 0; pi < nParts; pi++) {
      var labels = d.parts[pi] || ["HG"];
      for (si = 0; si < labels.length; si++) {
        var emb = d.embeds[ei++] || "";
        if (!emb) continue;
        plan.push({ part: pi + 1, server: labels[si], embed: emb });
      }
    }
    // 现解：3 并发池（站方与 VM 出口都扛不住 24 并行，全超时；3 并发实测通）
    var resolved = [];
    var planIdx = 0;
    var resolveWorker = function () {
      if (planIdx >= plan.length) return Promise.resolve();
      var it = plan[planIdx++];
      return opl_resolveEmbed(it.embed).then(function (r) {
        it.kind = r.kind;
        it.url = r.url;
        it.quality = r.quality || "";
        return resolveWorker();
      }).catch(function () {
        it.kind = "sniff";
        it.url = it.embed;
        it.quality = "";
        return resolveWorker();
      });
    };
    try {
      await Promise.all([resolveWorker(), resolveWorker(), resolveWorker()]);
      resolved = plan;
    } catch (e) {
      resolved = [];
      for (var ri = 0; ri < plan.length; ri++) {
        plan[ri].kind = "sniff";
        plan[ri].url = plan[ri].embed;
        plan[ri].quality = "";
        resolved.push(plan[ri]);
      }
    }
    // 死线路（embed 404）直接丢弃，不出集
    var alive = [];
    var ai;
    for (ai = 0; ai < resolved.length; ai++) {
      if (resolved[ai].kind !== "dead") alive.push(resolved[ai]);
    }
    resolved = alive;
    // VS：下载 API 有真实档位（1080p/720p/540p），详情时取档位出多集；取不到只留嗅探行
    var vsTierMap = {};
    var vsEmbeds = [];
    var vsSeen = {};
    for (var vi = 0; vi < resolved.length; vi++) {
      var ve = resolved[vi].embed || "";
      if (opl_hostOf(ve) === "vsembed.com" && !vsSeen[ve]) { vsSeen[ve] = 1; vsEmbeds.push(ve); }
    }
    for (var vj = 0; vj < vsEmbeds.length && vj < 3; vj++) {
      try {
        var vt = await opl_vsTiers(vsEmbeds[vj]);
        if (vt && vt.length) vsTierMap[vsEmbeds[vj]] = vt;
      } catch (e) { /* 留嗅探行 */ }
    }
    var eps = [];
    var epItems = [];
    var seasons = [];
    var firstUrl = "";
    var epNo = 0;
    for (pi = 0; pi < nParts; pi++) {
      var partNo = pi + 1;
      var seasonEps = [];
      var partItems = [];
      for (var k = 0; k < resolved.length; k++) {
        var it = resolved[k];
        if (it.part !== partNo) continue;
        var tiers = vsTierMap[it.embed] || null;
        if (tiers && it.kind !== "hls" && it.kind !== "mp4") {
          for (var ti = 0; ti < tiers.length; ti++) {
            epNo++;
            var tlab = "VS·" + tiers[ti];
            var ttitle = (nParts > 1 ? "第" + partNo + "集·" : "") + tlab;
            var tid = durl + "@@OL:" + partNo + ":VS·" + tiers[ti] + ":" + it.embed;
            var turl = opl_vsGetUrl(it.embed, tiers[ti]);
            eps.push({ name: ttitle, link: tid });
            var tse = { title: ttitle, episodeNumber: epNo };
            tse.videoUrl = turl;
            seasonEps.push(tse);
            var titem = { id: tid, type: "url", title: ttitle, mediaType: "movie", posterPath: pic, link: tid, episode: epNo, episodeNumber: epNo, seasonIndex: partNo, seasonNumber: partNo, videoUrl: turl, playerType: "system", customHeaders: { "User-Agent": opl_UA, "Referer": it.embed } };
            epItems.push(titem);
            partItems.push(titem);
            if (!firstUrl && turl) firstUrl = turl;
          }
          continue;
        }
        epNo++;
        var lab = "";
        var playerType = "system";
        var headers = null;
        if (it.kind === "hls" || it.kind === "mp4") {
          lab = (it.quality ? it.quality + "·" : "") + it.server;
          headers = { "User-Agent": opl_UA, "Referer": it.embed };
        } else {
          lab = "网页播放·" + it.server;
          playerType = "app";
        }
        var title = (nParts > 1 ? "第" + partNo + "集·" : "") + lab;
        var id = durl + "@@OL:" + partNo + ":" + it.server + ":" + it.embed;
        eps.push({ name: title, link: id });
        var se = { title: title, episodeNumber: epNo };
        se.videoUrl = it.url;
        seasonEps.push(se);
        var item = {
          id: id,
          type: "url",
          title: title,
          mediaType: "movie",
          posterPath: pic,
          link: id,
          episode: epNo,
          episodeNumber: epNo,
          seasonIndex: partNo,
          seasonNumber: partNo,
          videoUrl: it.url,
          playerType: playerType
        };
        if (headers) item.customHeaders = headers;
        epItems.push(item);
        partItems.push(item);
        if (!firstUrl && it.url) firstUrl = it.url;
      }
      if (seasonEps.length) {
        seasons.push({ seasonNumber: partNo, title: nParts > 1 ? "第" + partNo + "集" : "播放线路", name: nParts > 1 ? "第" + partNo + "集" : "播放线路", episodes: seasonEps });
      }
    }
    // 全死 / 解包失败：只留站内页嗅探行
    if (!epItems.length) {
      var sid = durl + "@@OL:1:WEB:" + durl;
      eps.push({ name: "网页播放", link: sid });
      seasons.push({ seasonNumber: 1, title: "播放线路", name: "播放线路", episodes: [{ title: "网页播放", episodeNumber: 1, videoUrl: durl }] });
      epItems.push({ id: sid, type: "url", title: "网页播放", mediaType: "movie", posterPath: pic, link: sid, episode: 1, episodeNumber: 1, seasonIndex: 1, seasonNumber: 1, videoUrl: durl, playerType: "app" });
      firstUrl = durl;
    }
    var result = {
      id: durl,
      type: "detail",
      title: name,
      name: name,
      description: "",
      mediaType: "movie",
      link: durl,
      coverUrl: pic,
      posterPath: pic,
      backdropPath: pic
    };
    if (eps.length) {
      result.episodes = eps;
      result.seasons = seasons;
      result.episodeItems = epItems;
      result.childItems = epItems;
    }
    if (taxGenres.length) result.genreItems = taxGenres;
    return result;
  } catch (e) {
    return { id: opl_unwrapLink(link) || "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// loadResource：@@OL:<part>:<server>:<embed> -> 该线路现解一行；永不抛错

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function opl_subExtractCode(text) {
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

function opl_avdbTierOf(name) {
  var opl_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(opl_t)) return 1;
  return 0;
}

function opl_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = opl_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof opl_unwrapLink === "function") ? opl_unwrapLink(params) : "";
    if (lk) {
      var c2 = opl_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function opl_avdbRowsFromDetail(dd) {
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

function opl_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = [];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["openload.mov"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function opl_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !opl_avdbIsOwnStreamHost(u);
}

function opl_avdbRawLinkOf(params) {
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

function opl_avdbIsOwnLink(raw) {
  if (opl_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return opl_avdbIsOwnStreamHost(raw);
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

async function opl_loadResourceWrap(params) {
  var rawLink = opl_avdbRawLinkOf(params);
  if (opl_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await opl_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = opl_codeFromParams(params);
    if (!code) return [];
    var hits = await opl_search({ keyword: code, page: 1 });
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
      var cc = opl_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var rows = [];
    try {
      var rr = await opl_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await opl_loadDetail(target);
        rows = opl_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return opl_avdbTierOf(b.name) - opl_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function opl_loadResource(params) {
  var rows = await opl_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = opl_avdbRawLinkOf(params);
    if (opl_avdbIsBareForeignStream(rawLink)) {
      var o = await opl_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function opl_loadResourceOrig(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = opl_t(params.link || params.url || params.id || "");
  if (!raw && params.item) raw = opl_t(params.item.link || params.item.id || "");
  if (!raw) return [];
  // 已是直链 m3u8 / mp4
  if (/\.m3u8(\?|#|$)/i.test(raw) && raw.indexOf("@@") < 0) {
    return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": opl_UA } }];
  }
  if (/\.mp4(\?|#|$)/i.test(raw) && raw.indexOf("@@") < 0) {
    return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": opl_UA } }];
  }
  var m = raw.match(/@@OL:(\d+):([^:]+):(https?:\/\/.*)$/);
  if (!m) {
    // 兜底：详情地址 -> 取详情首集（裸番号不是详情地址，直接回空防拼出畸形 URL）
    if (!/^https?:\/\//i.test(raw) && raw.indexOf("/") < 0) return [];
    try {
      var det = await opl_loadDetail(raw);
      var eps = det && det.episodeItems;
      if (eps && eps.length) {
        return await opl_loadResource({ link: eps[0].id });
      }
    } catch (e) { /* fall through */ }
    return [];
  }
  var embed = m[3];
  var server = m[2];
  if (opl_hostOf(embed) === "vsembed.com") {
    var tierM = server.match(/(\d+p)/);
    var tier = tierM ? tierM[1] : "";
    if (!tier) {
      try {
        var tiers = await opl_vsTiers(embed);
        if (tiers && tiers.length) tier = tiers[0];
      } catch (e) { tier = ""; }
    }
    if (tier) return [{ name: "VS·" + tier, url: opl_vsGetUrl(embed, tier), playerType: "system", customHeaders: { "User-Agent": opl_UA, "Referer": embed } }];
    return [{ name: "网页播放·VS", url: embed, playerType: "app" }];
  }
  var r = { kind: "sniff", url: embed };
  try {
    r = await opl_resolveEmbed(embed);
  } catch (e) { /* 保持嗅探行 */ }
  if (r.kind === "dead") {
    var durl0 = raw.split("@@OL:")[0];
    if (durl0) return [{ name: "网页播放", url: durl0, playerType: "app" }];
    return [];
  }
  if (r.kind === "hls" || r.kind === "mp4") {
    var om2 = embed.match(/^https?:\/\/[^\/]+/);
    var hdrs = { "User-Agent": opl_UA, "Referer": embed, "Origin": om2 ? om2[0] : "" };
    if (r.variants && r.variants.length > 1) {
      return r.variants.map(function (v) {
        return { name: server + "·" + (v.h ? v.h + "p" : "直链"), url: v.url, playerType: "system", customHeaders: hdrs };
      });
    }
    return [{ name: server, url: r.url, playerType: "system", customHeaders: hdrs }];
  }
  return [{ name: "网页播放·" + server, url: embed, playerType: "app" }];
}



// ---- SexTB stream 入口：按番号跨源现解（javct/javplayer 现铸嵌页 -> 原解析腿） ----
function sxbCodeOf(params) {
  var parts = [];
  function grab(v, depth) {
    if (v == null || depth > 4) return;
    if (typeof v === "string") { parts.push(v); return; }
    if (typeof v !== "object") return;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) grab(v[i], depth + 1); return; }
    var keys = ["title", "seriesName", "description", "id", "link", "url", "videoUrl", "name"];
    for (var k = 0; k < keys.length; k++) if (v[keys[k]] != null) grab(v[keys[k]], depth + 1);
    if (v.item) grab(v.item, depth + 1);
  }
  grab(params, 0);
  var text = parts.join(" ").toUpperCase();
  var m = text.match(/\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/) || text.match(/\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/) || text.match(/\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/);
  return m ? m[0].replace(/\s+/g, "-") : "";
}

async function sxbStreamRows(params) {
  var code = sxbCodeOf(params);
  if (!code) return [];
  var durl = "https://www.sextb.cc/" + code.toLowerCase();
  for (var round = 0; round < 2; round++) {
    if (round > 0) delete sxb_SX_CROSS_CACHE[durl];
    var cems = await sxb_crossEmbeds(durl, "");
    for (var ce = 0; ce < cems.length; ce++) {
      var rows = await sxb_resolveLine("F4", durl, { sniff: true, url: cems[ce] });
      var playable = (rows || []).filter(function (r) { return r && r.playerType === "system" && r.url; });
      if (playable.length) {
        return playable.map(function (r) {
          return { name: "SexTB " + (r.name || "播放"), url: r.url, playerType: r.playerType, customHeaders: r.customHeaders || { "User-Agent": sxb_UA } };
        });
      }
    }
    if (!cems.length) break;
  }
  return [];
}


var sxb_HOSTS = ["https://sextb.cc", "https://sextb.net"];

var sxb_SITE = sxb_HOSTS[0];

var sxb_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var sxb_REFERER = sxb_SITE + "/";
// SexTB 专用 HLS 代理 Worker（用户已部署，沿用蜘蛛写死地址）

var sxb_SEXTB_WORKER = "https://sextb-hls.li768435813.workers.dev";

// 核心分类 + 精选题材（与蜘蛛 CATS 一致，2026-10-20 从 /genres 实测）

function sxb_t(v) {
  return String(v == null ? "" : v).trim();
}


function sxb_clean(s) {
  return sxb_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}


function sxb_fixUrl(u) {
  u = sxb_t(u);
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return sxb_SITE + u;
  if (/^https?:\/\//.test(u)) return u;
  return sxb_SITE + "/" + u;
}


function sxb_hostOf(u) {
  var m = String(u || "").match(/^https?:\/\/([^/]+)/i);
  return m ? m[1].toLowerCase() : "";
}


function sxb_pathOf(url) {
  var u = sxb_t(url);
  var m = u.match(/^https?:\/\/[^/]+(\/.*)$/i);
  if (m) return m[1];
  return u.charAt(0) === "/" ? u : "/" + u;
}

// 拦截/验证页判定（与蜘蛛 isBlockedPage 一致，只认拦截页特有文案）

function sxb_isBlockedPage(html) {
  if (!html || typeof html !== "string") return true;
  if (html.length < 500) return true;
  var head = html.slice(0, 3000);
  if (/Your request was blocked/i.test(head)) return true;
  if (/<title>[^<]*(Just a moment|Attention Required)/i.test(head)) return true;
  if (/Performing security verification/i.test(head)) return true;
  if (/Sorry, you have been blocked/i.test(head)) return true;
  return false;
}


function sxb_pageHeaders(referer, extra) {
  var h = {
    "User-Agent": sxb_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
    "Referer": referer || sxb_REFERER
  };
  if (extra) for (var k in extra) h[k] = extra[k];
  return h;
}


async function sxb_rawGetText(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers, timeout: 8000 });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    if (body && !sxb_isBlockedPage(body)) {
      return body;
    }
  } catch (e) { /* 失败返回空 */ }
  return "";
}

// jina reader 兜底（直连全失败时用，与蜘蛛 fetchViaJina 一致）

async function sxb_fetchViaJina(host, path) {
  var jinaUrl = "https://r.jina.ai/" + host + path;
  try {
    var res = await Widget.http.get(jinaUrl, { headers: { "User-Agent": sxb_UA, "x-respond-with": "html" }, timeout: 10000 });
    var body = res && res.data != null ? String(res.data) : "";
    if (body && !sxb_isBlockedPage(body) && (body.indexOf("tray-item") >= 0 || body.length > 5000)) return body;
  } catch (e) { /* 失败返回空 */ }
  return "";
}

// 多域名 failover 取本站页面：.cc/.net 直连，全失败再逐个走 jina

async function sxb_getHtml(url, extraHeaders) {
  var host = sxb_hostOf(url);
  if (!/sextb\.(net|cc)$/.test(host)) {
    // 非本站 URL（embed 页等）直接原地址请求，不做拦截页判定
    try {
      var res = await Widget.http.get(url, { headers: sxb_pageHeaders(host ? "https://" + host + "/" : sxb_REFERER, extraHeaders) });
      var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
      return body || "";
    } catch (e) { return ""; }
  }
  var path = sxb_pathOf(url);
  var order = [];
  var first = "https://" + host;
  if (sxb_HOSTS.indexOf(first) >= 0) order.push(first);
  for (var i = 0; i < sxb_HOSTS.length; i++) if (order.indexOf(sxb_HOSTS[i]) < 0) order.push(sxb_HOSTS[i]);
  for (var j = 0; j < order.length; j++) {
    var html = await sxb_rawGetText(order[j] + path, sxb_pageHeaders(order[j] + "/", extraHeaders));
    if (html) {
      return html;
    }
  }
  for (var k = 0; k < order.length; k++) {
    var jh = await sxb_fetchViaJina(order[k], path);
    if (jh) {
      return jh;
    }
  }
  return "";
}

// ================= 列表 / 搜索 / 详情 =================

// 卡片解析（与蜘蛛 parseCards 一致）：div.tray-item > a[href="/{code}"]
// 封面取 data-src（src 是 default-cover 占位图），标题取 img alt，番号取 tray-item-code

function sxb_extractPlayerInfo(html) {
  var filmId = "";
  var fm = html.match(/filmId\s*[:=]\s*["']?(\d+)/);
  if (fm) filmId = fm[1];
  var episodes = [];
  var re = /<button[^>]*class="[^"]*btn-player episode[^"]*"[^>]*data-source="(\d+)"[^>]*data-id="(\d+)"[^>]*>(?:<i[^>]*><\/i>)?\s*([A-Z0-9]+)</g;
  var m;
  while ((m = re.exec(html)) !== null) {
    episodes.push({ filmId: m[1], episode: m[2], name: m[3] });
  }
  return { filmId: filmId, episodes: episodes };
}

// ================= 线路分集 + 点播解析（v1.0.1） =================

// 线路 token：<详情页>@<线路真名>（如 https://sextb.cc/jur-914@SW）；
// 无后缀 = 默认链；"sniff:" 前缀 = 网页嗅探兜底。

function sxb_parseLineToken(raw) {
  var s = sxb_t(raw);
  var m = s.match(/@([A-Za-z0-9]+)$/);
  if (m) return { durl: s.slice(0, -m[0].length), line: m[1].toUpperCase() };
  return { durl: s, line: "" };
}

// App 运行时常把卡片对象直接传给 loadDetail（chaturbate/24jav 同款）：
// 先摊平成字符串再用，String(对象) 会得 "[object Object]" 而断链。

function sxb_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}

// ---------- 设备侧 ajax（v1.0.6）：Worker /ajax 已死，见文件头 ----------
// Set-Cookie -> Cookie 头（只取真实 cookie 名值，剔 expires/path/domain 等属性；
// lai_javdo 同款写法，Widget.http 回传响应头时可用，取不到则回空串）。

function sxb_cookieFromHeaders(headers) {
  try {
    if (!headers) return "";
    var raw = "";
    if (typeof headers.getSetCookie === "function") {
      var arr = headers.getSetCookie();
      if (arr && arr.length) raw = arr.join(", ");
    }
    if (!raw) raw = headers["set-cookie"] || headers["Set-Cookie"] || "";
    if (Array.isArray(raw)) raw = raw.join(", ");
    if (typeof raw !== "string" || !raw) return "";
    var attrs = { expires: 1, path: 1, domain: 1, "max-age": 1, samesite: 1, secure: 1, httponly: 1 };
    var pairs = [];
    var seen = {};
    var re = /([A-Za-z0-9_-]+)=([^;,]+)/g;
    var m;
    while ((m = re.exec(raw))) {
      var name = m[1];
      if (attrs[name.toLowerCase()]) continue;
      if (seen[name]) continue;
      seen[name] = 1;
      pairs.push(name + "=" + m[2]);
    }
    return pairs.join("; ");
  } catch (e) { return ""; }
}

// 直取详情页，同时拿 Cookie（与 pt 同会话；只走直连，jina 腿无 Cookie）
// 手动跟跳逐跳收 set-cookie 进 jar：自动跟跳只暴露末跳响应头，中间跳的
// 会话 cookie 会丢，pt 与会话对不上时 ajax 被站方拒（全线转圈）。

async function sxb_fetchDetailFull(durl) {
  var host = sxb_hostOf(durl);
  var order = [];
  var first = "https://" + host;
  if (sxb_HOSTS.indexOf(first) >= 0) order.push(first);
  for (var i = 0; i < sxb_HOSTS.length; i++) if (order.indexOf(sxb_HOSTS[i]) < 0) order.push(sxb_HOSTS[i]);
  var diags = [];
  for (var j = 0; j < order.length; j++) {
    var jar = {};
    var hd0 = sxb_pageHeaders(order[j] + "/", null);
    hd0["Sec-CH-UA"] = '"Google Chrome";v="128", "Chromium";v="128", "Not;A=Brand";v="24"';
    hd0["Sec-CH-UA-Mobile"] = "?0";
    hd0["Sec-CH-UA-Platform"] = '"Windows"';
    hd0["Upgrade-Insecure-Requests"] = "1";
    try { var wres = await Widget.http.get(order[j] + "/", { headers: hd0, timeout: 12000 }); if (wres) sxb_absorbCookies(jar, wres.headers || {}); } catch (e) { /* 继续 */ }
    var cur = order[j] + sxb_pathOf(durl);
    var lastDiag = "EXC";
    for (var hop = 0; hop < 5; hop++) {
      var res = null;
      try {
        var hd = sxb_pageHeaders(order[j] + "/", null);
        hd["Sec-CH-UA"] = hd0["Sec-CH-UA"]; hd["Sec-CH-UA-Mobile"] = "?0"; hd["Sec-CH-UA-Platform"] = '"Windows"'; hd["Upgrade-Insecure-Requests"] = "1";
        var ck = sxb_jarToString(jar);
        if (ck) hd["Cookie"] = ck;
        res = await Widget.http.get(cur, { headers: hd, timeout: 15000 });
      } catch (e) { res = null; }
      if (!res) { lastDiag = "EXC"; break; }
      sxb_absorbCookies(jar, res.headers || {});
      var status = res.status != null ? res.status : (res.statusCode || 0);
      var hh = res.headers || {};
      var loc = hh.location || hh.Location || "";
      if (loc && status >= 300 && status < 400) {
        cur = /^https?:\/\//i.test(loc) ? loc : (order[j] + (loc.charAt(0) === "/" ? loc : "/" + loc));
        continue;
      }
      var body = res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
      lastDiag = status + ":" + body.length + (body && sxb_isBlockedPage(body) ? ":BLK" : "");
      if (body && !sxb_isBlockedPage(body)) { sxb_SX_DIR = order[j].replace("https://", "") + ":" + lastDiag; return { html: body, cookie: sxb_jarToString(jar), origin: order[j] }; }
      break;
    }
    diags.push(order[j].replace("https://", "") + ":" + lastDiag);
  }
  sxb_SX_DIR = diags.join(",");
  return { html: "", cookie: "", origin: "" };
}

function sxb_jarToString(jar) {
  var pairs = [];
  for (var k in jar) pairs.push(k + "=" + jar[k]);
  return pairs.join("; ");
}

function sxb_absorbCookies(jar, headers) {
  var c = sxb_cookieFromHeaders(headers);
  if (!c) return;
  var parts = c.split("; ");
  for (var i = 0; i < parts.length; i++) {
    var ix = parts[i].indexOf("=");
    if (ix > 0) jar[parts[i].slice(0, ix).trim()] = parts[i].slice(ix + 1).trim();
  }
}


var sxb_B64TAB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function sxb_b64ToBytes(b64) {
  var sxb_clean = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  while (sxb_clean.length % 4) sxb_clean += "=";
  var rev = {};
  var i;
  for (i = 0; i < sxb_B64TAB.length; i++) rev[sxb_B64TAB[i]] = i;
  var out = [];
  for (i = 0; i + 4 <= sxb_clean.length; i += 4) {
    var c0 = rev[sxb_clean[i]];
    var c1 = rev[sxb_clean[i + 1]];
    var c2 = sxb_clean[i + 2] === "=" ? 0 : rev[sxb_clean[i + 2]];
    var c3 = sxb_clean[i + 3] === "=" ? 0 : rev[sxb_clean[i + 3]];
    if (c0 == null || c1 == null || c2 == null || c3 == null) return null;
    out.push((c0 << 2) | (c1 >> 4));
    if (sxb_clean[i + 2] !== "=") out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (sxb_clean[i + 3] !== "=") out.push(((c2 & 3) << 6) | c3);
  }
  return out;
}
// XOR 解密 player_enc（Worker xorDecryptPlayer 同款，纯字符串操作）

function sxb_xorDecryptPlayer(enc, key) {
  if (!enc || !key) return "";
  var bytes = sxb_b64ToBytes(enc);
  if (!bytes || !bytes.length) return "";
  var out = "";
  for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i] ^ key.charCodeAt(i % key.length));
  return out;
}

function sxb_iframeSrc(playerHtml) {
  var html = String(playerHtml || "");
  var em = html.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/) || html.match(/<iframe[^>]+src="(\/\/[^"]+)"/);
  if (!em) return "";
  return em[1].indexOf("//") === 0 ? "https:" + em[1] : em[1];
}

function sxb_embedFromAjaxJson(j, pk) {
  if (!j || j.error) return "";
  if (j.player) return sxb_iframeSrc(j.player);
  if (j.player_enc && pk) return sxb_iframeSrc(sxb_xorDecryptPlayer(j.player_enc, pk));
  return "";
}

// 设备侧 POST /ajax/player（Worker v4Ajax 同款请求体与请求头）

var sxb_SX_STAGE = "";

var sxb_SX_DIR = "";

async function sxb_postAjaxPlayer(origin, filmId, episode, pt, pk, cookie, durl) {
  if (!Widget.http || typeof Widget.http.post !== "function") return "";
  var body = "episode=" + encodeURIComponent(episode) + "&filmId=" + encodeURIComponent(filmId) + "&pt=" + encodeURIComponent(pt);
  var headers = {
    "User-Agent": sxb_UA,
    "Referer": durl || (origin + "/"),
    "Origin": origin,
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
    "Sec-CH-UA": '"Google Chrome";v="128", "Chromium";v="128", "Not;A=Brand";v="24"',
    "Sec-CH-UA-Mobile": "?0",
    "Sec-CH-UA-Platform": '"Windows"',
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty"
  };
  if (cookie) headers["Cookie"] = cookie;
  try {
    var res = await Widget.http.post(origin + "/ajax/player", body, { headers: headers, timeout: 12000 });
    var raw = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    var j = null;
    try { j = raw ? JSON.parse(raw) : null; } catch (e) { j = null; }
    if (j && j.error) sxb_SX_STAGE = "AJAX_ERR:" + String(j.error).slice(0, 24);
    else if (res && res.status && res.status !== 200) sxb_SX_STAGE = "AJAX_HTTP:" + res.status;
    else if (!j) sxb_SX_STAGE = /just a moment|challenge-platform|cf_chl/i.test(raw) ? "AJAX_CF" : "AJAX_HTML:" + raw.length;
    var em = sxb_embedFromAjaxJson(j, pk);
    if (em) { sxb_SX_STAGE = "EMBED_OK"; return em; }
    if (j && !j.error) sxb_SX_STAGE = "NO_EMBED";
  } catch (e) { sxb_SX_STAGE = "AJAX_EXC:" + String((e && e.message) || e).slice(0, 24); }
  try {
    var wu = "https://sextb-hls.li768435813.workers.dev/ajax?o=" + encodeURIComponent(origin) + "&filmId=" + encodeURIComponent(filmId) + "&episode=" + encodeURIComponent(episode) + "&pt=" + encodeURIComponent(pt) + "&pk=" + encodeURIComponent(pk || "");
    var wr = await Widget.http.get(wu, { headers: { "User-Agent": sxb_UA }, timeout: 12000 });
    var wraw = wr && wr.data != null ? (typeof wr.data === "string" ? wr.data : JSON.stringify(wr.data)) : "";
    var wj = null;
    try { wj = wraw ? JSON.parse(wraw) : null; } catch (e) { wj = null; }
    if (wj && wj.ok && wj.embed) { sxb_SX_STAGE = "EMBED_OK_W"; return wj.embed; }
    sxb_SX_STAGE = (sxb_SX_STAGE ? sxb_SX_STAGE + "|" : "") + "WAJAX:" + String((wj && wj.error) || ("HTTP_" + (wr && wr.status))).slice(0, 20);
  } catch (e) { sxb_SX_STAGE = (sxb_SX_STAGE ? sxb_SX_STAGE + "|" : "") + "WAJAX_EXC"; }
  return "";
}

// 解析一条线路的嵌页（v1.0.6：设备侧 ajax 为主，Worker /ajax 仅作回落）。
// 回包形状不变：F4 嵌页 → Worker /f4 直链（sniff:false），其余 → 嵌页（sniff:true）。

async function sxb_resolveViaWorker(durl, ep) {
  var origin = "";
  try { origin = new URL(durl).origin; } catch (e) { return null; }
  for (var round = 0; round < 2; round++) {
    // 直取详情页 + Cookie（同会话）；直取失败回落 getHtml（jina，无 Cookie）
    var html = "";
    var cookie = "";
    var det = await sxb_fetchDetailFull(durl);
    if (det.html) { html = det.html; cookie = det.cookie; if (det.origin) origin = det.origin; }
    else {
      html = await sxb_getHtml(durl);
      try { var wr2 = await Widget.http.get(origin + "/", { headers: sxb_pageHeaders(origin + "/", null), timeout: 10000 }); if (wr2) cookie = sxb_cookieFromHeaders(wr2.headers || {}) || cookie; } catch (e) { /* 无 cookie 也试 */ }
    }
    if (!html) { sxb_SX_STAGE = "NO_HTML"; return null; }
    var pt = (html.match(/__pt\s*[:=]\s*["']([0-9a-fA-F]{16,})["']/) || [])[1] || "";
    var pk = (html.match(/__pk\s*[:=]\s*["']([0-9a-fA-F]{16,})["']/) || [])[1] || "";
    var info = sxb_extractPlayerInfo(html);
    if (!pt) { sxb_SX_STAGE = "NO_PT"; return null; }
    if (!info.filmId) { sxb_SX_STAGE = "NO_FILM"; return null; }
    if (!info.episodes.length) { sxb_SX_STAGE = "NO_EP"; return null; }
    var epObj = null;
    if (ep && ep !== "0") {
      for (var i = 0; i < info.episodes.length; i++) {
        if (String(info.episodes[i].name).toUpperCase() === String(ep).toUpperCase()) { epObj = info.episodes[i]; break; }
      }
    }
    if (!epObj) epObj = info.episodes[0];
    if (!epObj) return null;
    // 主：设备侧 POST
    var embed = await sxb_postAjaxPlayer(origin, info.filmId, epObj.episode, pt, pk, cookie, durl);
    if (embed) {
      var host = sxb_hostOf(embed);
      if (sxb_isF4Host(host)) {
        return { ok: true, url: sxb_SEXTB_WORKER + "/f4?u=" + encodeURIComponent(embed) + "&r=" + encodeURIComponent(durl), host: "f4", line: epObj.name, sniff: false };
      }
      return { ok: true, url: embed, host: host, line: epObj.name, sniff: true };
    }
    // 回落：Worker /ajax（站方 403 封 CF，基本已死，留作兜底）
    var u = sxb_SEXTB_WORKER + "/ajax?o=" + encodeURIComponent(origin)
      + "&filmId=" + encodeURIComponent(info.filmId)
      + "&episode=" + encodeURIComponent(epObj.episode)
      + "&pt=" + encodeURIComponent(pt) + "&pk=" + encodeURIComponent(pk);
    try {
      var res = await Widget.http.get(u, { headers: { "User-Agent": sxb_UA } });
      var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
      var o = null;
      try { o = body ? JSON.parse(body) : null; } catch (e) { o = null; }
      if (o && o.ok && o.embed) {
        var embed2 = String(o.embed);
        var host2 = sxb_hostOf(embed2);
        if (sxb_isF4Host(host2)) {
          return { ok: true, url: sxb_SEXTB_WORKER + "/f4?u=" + encodeURIComponent(embed2) + "&r=" + encodeURIComponent(durl), host: "f4", line: epObj.name, sniff: false };
        }
        return { ok: true, url: embed2, host: host2, line: epObj.name, sniff: true };
      }
    } catch (e) { /* 下一轮换新 pt */ }
  }
  return null;
}

// 主播单最高分辨率（只读实测值，没有就回 0，绝不编造）

function sxb_topResOf(text) {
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

async function sxb_probePlaylist(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": sxb_UA }, timeout: 10000 });
    var body = res && res.data != null ? String(res.data) : "";
    if (body.indexOf("#EXTM3U") >= 0) return { alive: true, topH: sxb_topResOf(body) };
    if (/no playable playlist|embed fetch|f4 embed|playlist fetch failed|not a playlist|bad u/i.test(body)) return { alive: false, topH: 0 };
    return { alive: null, topH: 0 };
  } catch (e) {
    return { alive: null, topH: 0 };
  }
}


function sxb_jsUnescapeSingle(s) {
  return String(s || "").replace(/\\(.)/g, function (m, c) {
    if (c === "n") return "\n";
    if (c === "r") return "\r";
    if (c === "t") return "\t";
    return c;
  });
}

// 纯字符串 Dean Edwards packer 解包（Worker 同款逻辑，禁 eval，纯字符串运算）

function sxb_unpackDeanEdwards(html) {
  var m = String(html || "").match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return "";
  var p = sxb_jsUnescapeSingle(m[1]);
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = sxb_jsUnescapeSingle(m[4]).split("|");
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

function sxb_extractHlsLinks(text) {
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


function sxb_resolveAbs(uri, base) {
  uri = sxb_t(uri);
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


function sxb_isF4Host(host) {
  return /f4scdn\.com|f4jav\.xyz|f4splay\.vip|f4stream\.com/i.test(host || "");
}


function sxb_workerUrl(embed, durl) {
  var f4 = sxb_isF4Host(sxb_hostOf(embed));
  return sxb_SEXTB_WORKER + (f4 ? "/f4" : "/v") + "?u=" + encodeURIComponent(embed) + "&r=h";
}

// 直解嵌页：取嵌页（设备 IP）→ 解 packer → 取 hls3（无 token）或 hls2；
// hls4 不要（其变体是带 PNG 假头的广告播单，直链无 Worker 剥头，原生播放器播不了）。
// 返回 {url, topH} 或 null；主播单探不到分辨率时 topH 为 0，地址照样可用。

async function sxb_extractDirectHls(embed, referer) {
  try {
    var res = await Widget.http.get(embed, { headers: { "User-Agent": sxb_UA, "Referer": referer || sxb_REFERER }, timeout: 20000 });
    var html = res && res.data != null ? String(res.data) : "";
    if (!html) return null;
    var links = sxb_extractHlsLinks(sxb_unpackDeanEdwards(html) || html);
    var raw = links.hls3 || links.hls2 || "";
    if (!raw) return null;
    var url = sxb_resolveAbs(raw, embed);
    var topH = 0;
    try {
      var pr = await sxb_probePlaylist(url, { "User-Agent": sxb_UA, "Referer": embed });
      if (pr.alive) topH = pr.topH;
    } catch (e) { /* 探不到按活处理 */ }
    return { url: url, topH: topH };
  } catch (e) {
    return null;
  }
}

// 单条线解线：Worker 行（system，探活+分辨率）→ 直解 hls3 行（system）→ 站内嗅探行（app）。
// r 为 /resolve 回包（或 null）；嗅探回包自带嵌页地址。F4 无嵌页可直解，Worker 行
// 探死时照样留出来（host 恢复后自愈），live=false 的行不进顶层。

function sxb_isDoodHost(u) {
  var host = "";
  try { host = new URL(u).hostname; } catch (e) { /* ignore */ }
  return /(^|\.)(dood\.[a-z]+|dsvplay\.com|doodstream\.[a-z]+|playmogo\.com)$/i.test(host || "");
}

async function sxb_resolveDoodDirect(embed, referer) {
  try {
    var res = await Widget.http.get(embed, { headers: { "User-Agent": sxb_UA, "Referer": referer || sxb_REFERER, "Accept": "text/html,*/*" }, timeout: 15000 });
    var page = res && res.data != null ? String(res.data) : "";
    if (!page) return "";
    var pm = page.match(/\/pass_md5\/[^'"]+/) || page.match(/pass_md5\/[^'"]+/);
    if (!pm) return "";
    var origin = new URL(embed).origin;
    var passPath = pm[0].charAt(0) === "/" ? pm[0] : "/" + pm[0];
    var token = passPath.split("/").pop();
    var r2 = await Widget.http.get(origin + passPath, { headers: { "User-Agent": sxb_UA, "Referer": embed, "Accept": "*/*" }, timeout: 12000 });
    var base = r2 && r2.data != null ? String(r2.data).trim() : "";
    if (/^https?:\/\//.test(base)) {
      return base + Math.random().toString(36).slice(2, 12) + "?token=" + token + "&expiry=" + Date.now();
    }
  } catch (e) { /* fallthrough */ }
  return "";
}


// 跨源现解：SexTB 详情被验证墙锁死时，用番号 slug 去同族站（javct/javplayer）
// 经 f4-sess 会话配对现铸嵌页，再走 resolveLine 解析腿。

var sxb_SESS_URL = "https://f4-sess-acme-a76e1.vercel.app/api/sess";

async function sxb_sessEmbed(u, line) {
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      var r = await Widget.http.get(sxb_SESS_URL + "?u=" + encodeURIComponent(u) + "&line=" + encodeURIComponent(line), { headers: { "User-Agent": sxb_UA, "Accept": "application/json" }, timeout: 12000 });
      var j = r && r.data != null ? (typeof r.data === "string" ? JSON.parse(r.data) : r.data) : null;
      if (j && j.ok && j.embed) return j.embed;
      if (j && j.error === "NO_LINE") return "";
    } catch (e) {}
  }
  return "";
}
// 快波现铸：单次 6 秒，不重试——冷启动播放不等慢腿（重试只在整轮落空时补一波）

async function sxb_sessEmbedFast(u, line) {
  try {
    var r = await Widget.http.get(sxb_SESS_URL + "?u=" + encodeURIComponent(u) + "&line=" + encodeURIComponent(line), { headers: { "User-Agent": sxb_UA, "Accept": "application/json" }, timeout: 6000 });
    var j = r && r.data != null ? (typeof r.data === "string" ? JSON.parse(r.data) : r.data) : null;
    if (j && j.ok && j.embed) return j.embed;
  } catch (e) {}
  return "";
}

function sxb_slugVariants(durl) {
  var m = String(durl).match(/\/([^/]+)\/?$/);
  var slug = m ? m[1].toLowerCase() : "";
  if (!slug) return [];
  var out = [slug];
  var base = slug;
  while (/-(rm|ltx|sub|leak|uncensored|english|chinese)$/i.test(base)) base = base.replace(/-(rm|ltx|sub|leak|uncensored|english|chinese)$/i, "");
  if (base !== slug) out.push(base);
  if (!/-rm$/i.test(slug)) out.push(slug + "-rm");
  if (base !== slug && out.indexOf(base + "-rm") < 0) out.push(base + "-rm");
  return out;
}

var sxb_SX_CROSS_CACHE = {};

async function sxb_crossEmbeds(durl, hint) {
  var hit = sxb_SX_CROSS_CACHE[durl];
  if (hit && Date.now() - hit.ts < 600000) return hit.list;
  if (hit && hit.pending) return hit.pending;
  var p = (async function () {
    var variants = sxb_slugVariants(durl);
    if (!variants.length) return [];
    var primary = [];
    for (var v = 0; v < variants.length; v++) primary.push("https://javct.net/v/" + variants[v]);
    var base = variants[variants.length - 1].replace(/-rm$/i, "");
    primary.push("https://javplayer.org/v/" + base);
    primary.push("https://javplayer.org/v/" + base + "-rm");
    var secondary = ["https://pubjav.com/play/" + base, "https://pubjav.com/play/" + base + "-rm"];
    var found = [];
    var collect = function (rs) { for (var i = 0; i < rs.length; i++) if (rs[i] && found.indexOf(rs[i]) < 0) found.push(rs[i]); };
    // F4 分波：快站先行（6 秒），落空才轮 PubJav，再落空才带重试补一波
    collect(await Promise.all(primary.map(function (du) { return sxb_sessEmbedFast(du, "F4"); })));
    if (!found.length) collect(await Promise.all(secondary.map(function (du) { return sxb_sessEmbedFast(du, "F4"); })));
    if (!found.length) collect(await Promise.all(primary.map(function (du) { return sxb_sessEmbed(du, "F4"); })));
    if (!found.length) {
      var all = primary.concat(secondary);
      var lines = ["SW", "FL", "DD", "ST"];
      for (var l = 0; l < lines.length; l++) {
        collect(await Promise.all(all.map(function (du) { return sxb_sessEmbedFast(du, lines[l]); })));
        if (found.length) break;
      }
    }
    return found.slice(0, 4);
  })();
  sxb_SX_CROSS_CACHE[durl] = { ts: Date.now(), pending: p, list: [] };
  var list = await p;
  // 空结果不缓存：一次抖动落空不锁死 10 分钟，下次点播重新现铸
  if (list.length) sxb_SX_CROSS_CACHE[durl] = { ts: Date.now(), list: list };
  else delete sxb_SX_CROSS_CACHE[durl];
  return list;
}


async function sxb_resolveLine(line, durl, r) {
  var rows = [];
  var embed = (r && r.sniff) ? r.url : "";
  var wUrl = "";
  if (r && r.ok && !r.sniff) wUrl = r.url;
  else if (embed) wUrl = sxb_workerUrl(embed, durl);
  if (wUrl) {
    var probe = await sxb_probePlaylist(wUrl, { "User-Agent": sxb_UA });
    if (probe.alive) {
      rows.push({ name: line + (probe.topH ? " · " + probe.topH + "p" : ""), url: wUrl, playerType: "system", customHeaders: { "User-Agent": sxb_UA }, live: true });
      // Worker 行已验活：不再串行取直链（省 3-4 趟取数，冷启动起播优先）
      if (embed) rows.push({ name: line + "·站内播放", url: embed, playerType: "app", customHeaders: { "User-Agent": sxb_UA, "Referer": durl }, live: true });
      return rows;
    }
    if (probe.alive === null) {
      rows.push({ name: line, url: wUrl, playerType: "system", customHeaders: { "User-Agent": sxb_UA }, live: true });
      return rows;
    }
    if (!embed) {
      rows.push({ name: line, url: wUrl, playerType: "system", customHeaders: { "User-Agent": sxb_UA }, live: false });
      return rows;
    }
  }
  if (embed && sxb_isDoodHost(embed)) {
    var mp4 = await sxb_resolveDoodDirect(embed, durl);
    if (mp4) {
      var dorg = "";
      try { dorg = new URL(embed).origin; } catch (e) {}
      rows.push({ name: line + "·MP4", url: mp4, playerType: "system", customHeaders: { "User-Agent": sxb_UA, "Referer": dorg + "/" }, live: true });
      rows.push({ name: line + "·站内播放", url: embed, playerType: "app", customHeaders: { "User-Agent": sxb_UA, "Referer": durl }, live: true });
      return rows;
    }
  }
  if (embed) {
    var d = await sxb_extractDirectHls(embed, durl);
    if (d) {
      var eorg = "";
      try { eorg = new URL(embed).origin; } catch (e) {}
      var dh = { "User-Agent": sxb_UA, "Referer": embed };
      if (eorg) dh["Origin"] = eorg;
      // v1.0.10：直链行置首（javct 同款直链+Referer/Origin 真机已证能播；
      // Vercel 代理出口取分片常被 CDN 拒，故代理行降为第二行）。
      var px = "https://f4-sess-acme-a76e1.vercel.app/api/hls?u=" + encodeURIComponent(d.url) + "&r=" + encodeURIComponent(embed);
      rows.push({ name: line + "·直链" + (d.topH ? "·" + d.topH + "p" : ""), url: d.url, playerType: "system", customHeaders: dh, live: true });
      rows.push({ name: line + "·代理" + (d.topH ? "·" + d.topH + "p" : ""), url: px, playerType: "system", customHeaders: { "User-Agent": sxb_UA }, live: true });
      rows.push({ name: line + "·站内播放", url: embed, playerType: "app", customHeaders: { "User-Agent": sxb_UA, "Referer": durl }, live: true });
      return rows;
    }
    rows.push({ name: line + "·站内播放", url: embed, playerType: "app", customHeaders: { "User-Agent": sxb_UA, "Referer": durl }, live: true });
    return rows;
  }
  return rows;
}

// 详情页线路入口：每条线同时进 episodes、seasons[0].episodes、episodeItems，集内带 videoUrl。
// rowsByLine 为 {线名: [行...]}；某条线一行都解不出时线名照样留出来（videoUrl 回详情页、
// link 留 token，点它走 loadResource 再解一次），不整条线消失。

function sxb_sniffLine(durl) {
  return [{
    name: "网页嗅探",
    url: durl,
    playerType: "app",
    customHeaders: { "User-Agent": sxb_UA, "Referer": sxb_REFERER },
    description: "各线路均未解出，交播放器 WebView 嗅探详情页。"
  }];
}

// stream 模块入口：点集时按所选线路现解（v1.0.4：只调 Worker /resolve，现解多行，
// 模块内不再取详情页、不做 ajax、不碰 Cookie）。
// token 形如 <durl>@<线路名>；无后缀 = 默认链；sniff: 前缀 = 嗅探兜底；
// 已是 Worker 直链（/f4?//v?）或 embed 直链的入参直接原样出流。

async function sxb_loadResource(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = sxb_unwrapLink(params.link || params.url || params.id || (params.item && (params.item.link || params.item.id || params.item.url)) || "");
  if (!raw) return [];
  if (raw.indexOf("sniff:") === 0) {
    var sd = raw.slice(6);
    return sd ? sxb_sniffLine(sd) : [];
  }
  // 已是 Worker 直链：直接出 system 行（详情页 episodeItems 点播即此路）
  if (raw.indexOf(sxb_SEXTB_WORKER + "/f4?") === 0 || raw.indexOf(sxb_SEXTB_WORKER + "/v?") === 0) {
    return [{ name: "SexTB播放", url: raw, playerType: "system", customHeaders: { "User-Agent": sxb_UA } }];
  }
  // 已是某线路 embed 直链（非本站 URL）：交 WebView 嗅探
  if (/^https?:\/\//.test(raw) && raw.indexOf("sextb.") < 0) {
    return [{ name: "网页嗅探", url: raw, playerType: "app", customHeaders: { "User-Agent": sxb_UA, "Referer": sxb_REFERER }, description: "各线路均未解出，交播放器 WebView 嗅探详情页。" }];
  }
  var tok = sxb_parseLineToken(raw);
  var durl = tok.durl;
  var hint = tok.line;
  if (!/^https?:\/\//.test(durl)) durl = sxb_fixUrl(durl);
  try {
    // 跨源优先：本站详情被验证墙锁死，Worker 令牌流必败且串行取数久，
    // 冷启动先走跨源现铸（快波），解不出再回落 Worker 令牌流
    var crossTry = async function () {
      var cems = await sxb_crossEmbeds(durl, hint);
      for (var ce = 0; ce < cems.length; ce++) {
        var crows = await sxb_resolveLine(hint || "F4", durl, { sniff: true, url: cems[ce] });
        var playable = crows.filter(function (r) { return r.playerType === "system"; });
        if (playable.length) {
          var cout = [];
          for (var ci = 0; ci < crows.length; ci++) cout.push({ name: crows[ci].name, url: crows[ci].url, playerType: crows[ci].playerType, customHeaders: crows[ci].customHeaders });
          return cout;
        }
      }
      return null;
    };
    var out1 = await crossTry();
    if (out1) return out1;
    var r = await sxb_resolveViaWorker(durl, hint || "0");
    var rows = await sxb_resolveLine(hint || (r && r.line) || "SexTB播放", durl, r);
    if (rows.length) {
      var out = [];
      for (var i = 0; i < rows.length; i++) out.push({ name: rows[i].name, url: rows[i].url, playerType: rows[i].playerType, customHeaders: rows[i].customHeaders });
      return out;
    }
    delete sxb_SX_CROSS_CACHE[durl];
    var out2 = await crossTry();
    if (out2) return out2;
    return sxb_sniffLine(durl);
  } catch (e) {
    return sxb_sniffLine(durl);
  }
}



// ================= Supjav 腿（2026-12-07 新增，照主模块 3.1.1 真机已证路子）=================
// supjav.xxx：/search?s=<番号> → /<id>.html 详情 data-link → /play/ 页 iframe →
// upload18/playrandom 包装页跟进 iframe 帧 ≤3 跳 → PLAYER_CONFIG helvid m3u8 →
// 读 master 出真实档位；helvid 只带 iPhone UA 不带 Referer；直连被拦落 dfetch 中转。
var spj_SITE = "https://supjav.xxx";
var spj_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
function spj_t(v) { return String(v == null ? "" : v).trim(); }
function spj_clean(s) { return spj_t(s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " "); }
function spj_bodyOf(res) {
  if (!res) return "";
  if (typeof res === "string") return res;
  var d = res.data;
  if (typeof d === "string") return d;
  if (d != null) { try { return JSON.stringify(d); } catch (e) { return String(d); } }
  return "";
}
async function spj_fetchText(url, ref) {
  var res = await Widget.http.get(url, { headers: { "User-Agent": spj_UA, "Referer": ref || (spj_SITE + "/"), "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8" }, timeout: 20000 });
  return spj_bodyOf(res);
}
function spj_isHelvid(u) { return /^https?:\/\/[^/]*helvid\.com\//i.test(String(u || "")); }
async function spj_resolveUpload18(embedUrl) {
  var cur = embedUrl;
  var ref = spj_SITE + "/";
  for (var hop = 0; hop < 4; hop++) {
    var html = "";
    try { html = await spj_fetchText(cur, ref); } catch (e) { html = ""; }
    if (!html || html.indexOf("Your request was blocked") >= 0) {
      try {
        var rr = await Widget.http.get("https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=" + encodeURIComponent(cur) + "&r=" + encodeURIComponent(ref), { headers: { "User-Agent": spj_UA }, timeout: 25000 });
        var rb = spj_bodyOf(rr);
        if (rb && rb.length > 200) html = rb;
      } catch (e) {}
    }
    if (!html) return "";
    var m = html.match(/window\.PLAYER_CONFIG\s*=\s*(\{.*?\});/s);
    if (m) {
      try {
        var cfg = JSON.parse(m[1]);
        var url = spj_t(cfg.m3u8).replace(/\\\//g, "/");
        if (/^https?:\/\/[^/]*helvid\.com\/m\//.test(url)) return url;
        if (/^https?:\/\//.test(url) && url.indexOf(".m3u8") >= 0) return url;
      } catch (e) {}
    }
    var gm = html.match(/"m3u8"\s*:\s*"([^"]+)"/) || html.match(/file\s*:\s*"([^"]+\.m3u8[^"]*)"/) || html.match(/(https?:\\?\/\\?\/[^\s"']+\.m3u8[^\s"']*)/);
    if (gm) {
      var gu = gm[1].replace(/\\\//g, "/");
      if (/^https?:\/\//.test(gu)) return gu;
    }
    var im = html.match(/<iframe[^>]+src="([^"]+)"/i);
    if (!im) return "";
    var nxt = im[1].replace(/&amp;/g, "&");
    if (nxt.indexOf("//") === 0) nxt = "https:" + nxt;
    else if (nxt.charAt(0) === "/") nxt = cur.replace(/^(https?:\/\/[^/]+).*/, "$1") + nxt;
    ref = cur;
    cur = nxt;
  }
  return "";
}
async function spj_rowsOfMaster(m3u8, embedUrl) {
  var rows = [];
  try {
    var res = await Widget.http.get(m3u8, { headers: spj_isHelvid(m3u8) ? { "User-Agent": spj_UA } : { "User-Agent": spj_UA, "Referer": embedUrl || spj_SITE + "/" }, timeout: 15000 });
    var txt = spj_bodyOf(res);
    if (!txt || txt.indexOf("#EXTM3U") < 0) return [{ name: "播放", url: m3u8 }];
    if (txt.indexOf("#EXT-X-STREAM-INF") < 0) return [{ name: "播放", url: m3u8 }];
    var lines = txt.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].indexOf("#EXT-X-STREAM-INF") !== 0) continue;
      var rm = lines[i].match(/RESOLUTION=\d+x(\d+)/);
      var h = rm ? parseInt(rm[1], 10) : 0;
      var vurl = "";
      for (var j = i + 1; j < lines.length; j++) {
        var s2 = lines[j].trim();
        if (!s2 || s2.charAt(0) === "#") continue;
        vurl = s2; break;
      }
      if (!vurl) continue;
      var abs = vurl;
      try { abs = new URL(vurl, m3u8).href; } catch (e) {}
      rows.push({ name: h ? h + "p" : "播放", url: abs, h: h });
    }
    rows.sort(function (a, b) { return b.h - a.h; });
    return rows.length ? rows : [{ name: "播放", url: m3u8 }];
  } catch (e) {
    return [{ name: "播放", url: m3u8 }];
  }
}
async function spj_loadResource(params) {
  try {
    var code = aggCodeOf(params || {});
    if (!code) return [];
    var html = await spj_fetchText(spj_SITE + "/search?s=" + encodeURIComponent(code));
    if (!html) return [];
    var norm = code.toLowerCase().replace(/[-_]/g, "");
    var target = "";
    var cardRe = /<a\s[^>]*href="(https?:\/\/supjav\.xxx\/(\d+)\.html)"[^>]*title="([^"]*)"[^>]*>/g;
    var cm;
    while ((cm = cardRe.exec(html)) !== null) {
      var tt = spj_clean(cm[3]);
      var cc = aggCodeOf({ title: tt }).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === norm) { target = cm[1]; break; }
      if (!target && tt.toLowerCase().replace(/[-_]/g, "").indexOf(norm) >= 0) target = cm[1];
    }
    if (!target) return [];
    var dhtml = await spj_fetchText(target, spj_SITE + "/search?s=" + encodeURIComponent(code));
    if (!dhtml) return [];
    var leak = /无码流出|Reducing Mosaic|减码|破解|LTX/i.test(dhtml.slice(0, 20000));
    var rows = [];
    var dlRe = /data-link="(https?:\/\/supjav\.xxx\/play\/[^"]+)"/g;
    var dm;
    var idx = 0;
    while ((dm = dlRe.exec(dhtml)) !== null && idx < 3) {
      idx++;
      try {
        var playPage = await spj_fetchText(dm[1], target);
        var im = playPage.match(/<iframe[^>]+src="([^"]+)"/i);
        if (!im) continue;
        var embedUrl = im[1].indexOf("//") === 0 ? "https:" + im[1] : im[1];
        var m3u8 = await spj_resolveUpload18(embedUrl);
        if (!m3u8) continue;
        var trows = await spj_rowsOfMaster(m3u8, embedUrl);
        for (var r = 0; r < trows.length; r++) {
          rows.push({
            name: (leak ? "无码流出·" : "") + trows[r].name,
            url: trows[r].url,
            playerType: "system",
            customHeaders: spj_isHelvid(trows[r].url) ? { "User-Agent": spj_UA } : { "User-Agent": spj_UA, "Referer": embedUrl }
          });
        }
      } catch (e) {}
    }
    return rows;
  } catch (e) {
    return [];
  }
}

var jxx_HOST = "https://www.javxxx.me";

var jxx_JINA = "https://r.jina.ai/";

var jxx_JX_RELAY = "https://f4-sess-acme-a76e1.vercel.app/api/jxrelay";

var jxx_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

function jxx_t(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }

function jxx_stripTags(s) { return jxx_t(String(s || "").replace(/<[^>]+>/g, " ")); }

function jxx_absUrl(u, base) {
  u = String(u || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  var b = base || jxx_HOST;
  return b + (u.charAt(0) === "/" ? u : "/" + u);
}

function jxx_isCfBlock(s) { return /Just a moment|Attention Required|challenges\.cloudflare/i.test(s || ""); }

function jxx_isRealHtml(s) {
  if (!s || typeof s !== "string") return false;
  if (jxx_isCfBlock(s)) return false;
  if (s.length < 1000) return false;
  return true;
}

function jxx_bodyOf(res) {
  if (!res || res.data == null) return "";
  return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
}


async function jxx_httpGet(url, headers, timeoutMs) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": jxx_UA }, timeout: timeoutMs || 20000 });
    return jxx_bodyOf(res);
  } catch (e) { return ""; }
}
// 取页：直连优先，失败走 jina HTML（回完整 HTML 含 data-ts-live）

async function jxx_getText(url, referer) {
  var direct = await jxx_httpGet(url, {
    "User-Agent": jxx_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jxx_HOST + "/"
  }, 15000);
  if (jxx_isRealHtml(direct)) return direct;
  var jh = await jxx_httpGet(jxx_JINA + url, { "User-Agent": jxx_UA, "x-respond-with": "html" }, 30000);
  if (jh && jh.length > 1000 && !jxx_isCfBlock(jh) && /thumb-block|player-wrapper|video-img/.test(jh)) return jh;
  var jf = await jxx_httpGet("https://f4-sess-acme-a76e1.vercel.app/api/jfetch?u=" + encodeURIComponent(url), { "User-Agent": jxx_UA }, 30000);
  if (jf && jf.length > 1000 && !jxx_isCfBlock(jf) && /thumb-block|player-wrapper|video-img/.test(jf)) return jf;
  return direct && direct.length > 1000 ? direct : "";
}

// ---------- base64 / RC4（纯 JS）----------

var jxx_B64A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function jxx_b64ToBytes(b64) {
  var clean = String(b64 || "").replace(/[^A-Za-z0-9+\/=]/g, "");
  var out = [];
  for (var i = 0; i + 4 <= clean.length; i += 4) {
    var c0 = jxx_B64A.indexOf(clean[i]), c1 = jxx_B64A.indexOf(clean[i + 1]);
    var c2 = clean[i + 2] === "=" ? 0 : jxx_B64A.indexOf(clean[i + 2]);
    var c3 = clean[i + 3] === "=" ? 0 : jxx_B64A.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return [];
    out.push((c0 << 2) | (c1 >> 4));
    if (clean[i + 2] !== "=") out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (clean[i + 3] !== "=") out.push(((c2 & 3) << 6) | c3);
  }
  return out;
}

function jxx_bytesToB64(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += jxx_B64A[b0 >> 2] + jxx_B64A[((b0 & 3) << 4) | (b1 >> 4)] +
      (i + 1 < bytes.length ? jxx_B64A[((b1 & 15) << 2) | (b2 >> 6)] : "=") +
      (i + 2 < bytes.length ? jxx_B64A[b2 & 63] : "=");
  }
  return out;
}

function jxx_strToBytes(s) {
  var out = [];
  for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xff);
  return out;
}

function jxx_bytesToStr(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

function jxx_rc4(keyBytes, dataBytes) {
  var S = [];
  var i, j;
  for (i = 0; i < 256; i++) S[i] = i;
  j = 0;
  for (i = 0; i < 256; i++) {
    j = (j + S[i] + keyBytes[i % keyBytes.length]) & 0xff;
    var tmp = S[i]; S[i] = S[j]; S[j] = tmp;
  }
  var out = [];
  i = 0; j = 0;
  for (var n = 0; n < dataBytes.length; n++) {
    i = (i + 1) & 0xff;
    j = (j + S[i]) & 0xff;
    var tmp2 = S[i]; S[i] = S[j]; S[j] = tmp2;
    out.push(dataBytes[n] ^ S[(S[i] + S[j]) & 0xff]);
  }
  return out;
}

function jxx_fme(tsId, encB64, isFirst) {
  var suffix = isFirst ? "_0x48107a" : "undefined";
  var keyB64 = jxx_bytesToB64(jxx_strToBytes(String(tsId) + suffix));
  var keyStr = keyB64.split("").reverse().join("");
  var keyBytes = jxx_strToBytes(keyStr);
  var cipher = jxx_b64ToBytes(encB64);
  if (!cipher.length || !keyBytes.length) return "";
  var mid = jxx_rc4(keyBytes, cipher);
  var plain = jxx_b64ToBytes(jxx_bytesToStr(mid));
  if (!plain.length) return "";
  return jxx_bytesToStr(plain);
}

function jxx_configDecrypt(blob, iframeAbs) {
  try {
    var m = String(iframeAbs || "").match(/^https?:\/\/[^\/]+([^?#]*)(\?[^#]*)?/);
    var pathSearch = (m ? m[1] : "") + (m && m[2] ? m[2] : "");
    var keyStr = jxx_bytesToB64(jxx_strToBytes(pathSearch)).substring(6, 22);
    var keyB64 = jxx_bytesToB64(jxx_strToBytes(keyStr + "_0x59a0e4"));
    var keyBytes = jxx_strToBytes(keyB64.split("").reverse().join(""));
    var cipher = jxx_b64ToBytes(blob);
    if (!cipher.length || !keyBytes.length) return null;
    var plain = jxx_b64ToBytes(jxx_bytesToStr(jxx_rc4(keyBytes, cipher)));
    if (!plain.length) return null;
    return JSON.parse(jxx_bytesToStr(plain));
  } catch (e) { return null; }
}

// ---------- 分类 v 号 ----------

function jxx_parseCards(html) {
  var items = [];
  if (!html) return items;
  var seen = {};
  var blocks = String(html).split(/thumb-block/);
  for (var i = 1; i < blocks.length; i++) {
    var b = blocks[i];
    var hm = b.match(/href="(?:https?:\/\/[^"]*)?\/video\/([a-z0-9\-]+)\/?"/i);
    if (!hm) continue;
    var slug = hm[1].toLowerCase();
    if (seen[slug]) continue;
    seen[slug] = 1;
    var cover = "";
    var cm = b.match(/data-wpsrc="([^"]+)"/i) || b.match(/data-lazy-src="([^"]+)"/i) || b.match(/data-src="([^"]+)"/i) || b.match(/srcset="([^"\s,]+)/i) || b.match(/<img[^>]+src="([^"]+)"/i);
    if (cm) cover = cm[1];
    if (/^blob:|\.svg($|\?)/i.test(cover)) cover = "";
    cover = jxx_absUrl(cover.replace(/&amp;/g, "&"), jxx_HOST);
    var title = "";
    var tm = b.match(/<a[^>]+title="([^"]+)"/i) || b.match(/<h3[^>]*>\s*<a[^>]*>([^<]+)<\/a>/i);
    if (tm) title = jxx_stripTags(tm[1]);
    var dur = "";
    var dm = b.match(/video-duration[^>]*>([^<]+)</i);
    if (dm) dur = jxx_t(dm[1]);
    var link = jxx_HOST + "/video/" + slug + "/";
    items.push({
      id: "jx_" + slug,
      type: "url",
      mediaType: "movie",
      title: title || slug.toUpperCase(),
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      remark: dur,
      description: "",
      link: link
    });
  }
  return items;
}

function jxx_errItem(msg) {
  return [{ id: "err", type: "url", mediaType: "movie", title: msg || "加载失败，请稍后重试", posterPath: "", coverUrl: "", backdropPath: "", remark: "", description: "", link: "" }];
}

async function jxx_listFromUrl(url) {
  var html = await jxx_getText(url, jxx_HOST + "/");
  var items = jxx_parseCards(html);
  return items.length ? items : jxx_errItem("暂时无法加载");
}

async function jxx_searchVideos(params) {
  params = params || {};
  var kw = jxx_t(params.keyword || params.wd || "");
  if (!kw) return [];
  var pg = Math.max(1, parseInt(params.page, 10) || 1);
  return jxx_listFromUrl(jxx_HOST + "/?s=" + encodeURIComponent(kw) + (pg > 1 ? "&paged=" + pg : ""));
}

// ---------- 标签/片商索引（筛选小卡片）----------

async function jxx_postPlayApi(detailUrl, body) {
  var apiUrl = jxx_HOST + "/api/play/";
  try {
    var res = await Widget.http.post(apiUrl, body, {
      headers: {
        "User-Agent": jxx_UA,
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Referer": detailUrl,
        "Origin": jxx_HOST,
        "X-Requested-With": "XMLHttpRequest"
      },
      timeout: 20000
    });
    var raw = jxx_bodyOf(res);
    var j = raw ? JSON.parse(raw) : null;
    if (j && j.status === true && j.data) return j;
  } catch (e) { /* 落中转 POST */ }
  try {
    var res2 = await Widget.http.post("https://f4-sess-acme-a76e1.vercel.app/api/jpost?u=" + encodeURIComponent(apiUrl), body, {
      headers: { "User-Agent": jxx_UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "x-ref": detailUrl },
      timeout: 20000
    });
    var raw2 = jxx_bodyOf(res2);
    var j2 = raw2 ? JSON.parse(raw2) : null;
    if (j2 && j2.status === true && j2.data) return j2;
  } catch (e) { /* 无中转 */ }
  return null;
}

async function jxx_fetchIframeHtml(iframeAbs, detailUrl) {
  var h1 = await jxx_httpGet(iframeAbs, { "User-Agent": jxx_UA, "Referer": detailUrl, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8" }, 20000);
  if (h1 && h1.indexOf("data-config") >= 0) return h1;
  var h2 = await jxx_httpGet("https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=" + encodeURIComponent(iframeAbs), { "User-Agent": jxx_UA }, 20000);
  if (h2 && h2.indexOf("data-config") >= 0) return h2;
  return "";
}
// Streamtape get_video 跟跳到最终 tapecontent（手动跟跳）

async function jxx_resolveStreamtape(file) {
  if (!/streamtape\.com\/get_video/i.test(file)) return file;
  var cur = file;
  for (var hop = 0; hop < 4; hop++) {
    try {
      var res = await Widget.http.get(cur, { headers: { "User-Agent": jxx_UA, "Referer": "https://streamtape.com/" }, timeout: 15000 });
      if (!res) break;
      var hh = res.headers || {};
      var loc = hh.location || hh.Location || "";
      var status = res.status != null ? res.status : (res.statusCode || 0);
      if (loc && status >= 300 && status < 400) {
        try { cur = new URL(loc, cur).href; } catch (e) { break; }
        continue;
      }
      break;
    } catch (e) { break; }
  }
  return cur;
}

async function jxx_resolveEp(detailUrl, tsId, token, ep) {
  var body = "sources=" + encodeURIComponent(token) + "&ep=" + ep + "&ver=2";
  var resp = await jxx_postPlayApi(detailUrl, body);
  if (!resp) return [];
  var iframeUrl = jxx_fme(tsId, String(resp.data), false);
  if (!iframeUrl) return [];
  var iframeAbs = jxx_absUrl(iframeUrl, jxx_HOST);
  if (/\.(m3u8|mp4)(\?[^"'<>\s]*)?$/i.test(iframeAbs)) {
    return [{ name: "正片", url: iframeAbs, type: /\.m3u8/i.test(iframeAbs) ? "hls" : "mp4" }];
  }
  var iframeHtml = await jxx_fetchIframeHtml(iframeAbs, detailUrl);
  var bm = iframeHtml.match(/data-config="([^"]+)"/);
  var blob = bm ? bm[1] : "";
  if (blob) {
    var cfg = jxx_configDecrypt(blob, iframeAbs);
    if (cfg && cfg.src) {
      try {
        var sources = JSON.parse(jxx_bytesToStr(jxx_b64ToBytes(String(cfg.src))));
        var lines = [];
        for (var i = 0; i < (sources || []).length; i++) {
          var it = sources[i];
          if (!it || !it.file) continue;
          var file = String(it.file).replace(/\\\//g, "/");
          var type = jxx_t(it.type || "").toLowerCase();
          var isMp4 = type === "mp4" || /\.mp4(\?|$)/i.test(file) || /streamtape\.com\/get_video/i.test(file);
          if (isMp4) file = await jxx_resolveStreamtape(file);
          var label = jxx_t(it.label || "");
          lines.push({ name: label && label !== "auto" ? label : (isMp4 ? "MP4" : "HLS"), url: file, type: isMp4 ? "mp4" : "hls" });
        }
        if (lines.length) return lines;
      } catch (e) { /* 落空 */ }
    }
  }
  return [];
}

function jxx_parseScenes(html) {
  var scenes = [];
  var re = /<a[^>]+index="(\d+)"[^>]*>([^<]*)<\/a>/gi;
  var m;
  var seg = String(html || "");
  var si = seg.indexOf('id="scenes"');
  if (si < 0) si = seg.indexOf("id='scenes'");
  if (si >= 0) seg = seg.slice(si, si + 8000);
  while ((m = re.exec(seg)) !== null) {
    var idx = parseInt(m[1], 10);
    if (idx >= 1) scenes.push({ ep: idx, name: jxx_stripTags(m[2]) });
  }
  return scenes;
}

async function jxx_resolvePlay(detailUrl, html) {
  var idm = String(html || "").match(/data-ts-id="([^"]+)"/);
  var lvm = String(html || "").match(/data-ts-live="([^"]+)"/);
  var tsId = idm ? idm[1] : "";
  var tsLive = lvm ? lvm[1] : "";
  if (!tsId || !tsLive) return [];
  var token = jxx_fme(tsId, tsLive, true);
  if (!token) return [];
  var scenes = jxx_parseScenes(html);
  var rows = [];
  if (scenes.length > 1) {
    var picked = scenes.slice(0, 6);
    for (var i = 0; i < picked.length; i++) {
      var lines = await jxx_resolveEp(detailUrl, tsId, token, picked[i].ep);
      for (var j = 0; j < lines.length; j++) {
        rows.push({ name: (picked[i].name || ("场景" + picked[i].ep)) + "·" + lines[j].name, url: lines[j].url, type: lines[j].type, ep: picked[i].ep, idx: rows.length });
      }
    }
    return rows;
  }
  var lines1 = await jxx_resolveEp(detailUrl, tsId, token, 1);
  for (var k = 0; k < lines1.length; k++) {
    rows.push({ name: lines1[k].name, url: lines1[k].url, type: lines1[k].type, ep: 1, idx: k });
  }
  return rows;
}

function jxx_relayUrl(slug, ep, idx) {
  return jxx_JX_RELAY + "?slug=" + encodeURIComponent(slug) + "&ep=" + (ep || 1) + "&idx=" + (idx || 0);
}

function jxx_rowsToEpisodes(rows, slug) {
  var eps = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var isHls = r.type === "hls" || /\.m3u8(\?|$)/i.test(r.url);
    eps.push({
      id: "jx:" + slug + "@" + (r.ep || 1) + "@" + (r.idx || 0),
      type: "url",
      title: r.name || (isHls ? "HLS" : "MP4"),
      videoUrl: isHls ? jxx_relayUrl(slug, r.ep, r.idx) : r.url,
      playerType: "system",
      seasonNumber: 1,
      episodeNumber: i + 1,
      customHeaders: { "User-Agent": jxx_UA, "Referer": isHls ? jxx_HOST + "/" : "https://streamtape.com/" }
    });
  }
  if (!eps.length && slug) {
    eps.push({
      id: "jx:" + slug + "@1@0",
      type: "url",
      title: "正片",
      videoUrl: jxx_relayUrl(slug, 1, 0),
      playerType: "system",
      seasonNumber: 1,
      episodeNumber: 1,
      customHeaders: { "User-Agent": jxx_UA, "Referer": jxx_HOST + "/" }
    });
  }
  return eps;
}

// ---------- 详情 ----------

function jxx_metaOf(html, prop) {
  var m = String(html || "").match(new RegExp('property="' + prop + '"[^>]*content="([^"]*)"', "i")) ||
    String(html || "").match(new RegExp('content="([^"]*)"[^>]*property="' + prop + '"', "i"));
  return m ? jxx_stripTags(m[1]) : "";
}

function jxx_taxLinks(html, kind) {
  var out = [];
  var seen = {};
  var re = new RegExp('href="[^"]*/' + kind + '/([a-z0-9\\-]+)/"[^>]*>([^<]{1,40})<', "gi");
  var m;
  while ((m = re.exec(html || "")) !== null) {
    var slug = m[1].toLowerCase();
    var name = jxx_stripTags(m[2]);
    if (!slug || !name || seen[slug]) continue;
    if (/^ALL /i.test(name)) continue;
    seen[slug] = 1;
    out.push({ slug: slug, name: name });
  }
  return out;
}

async function jxx_loadDetail(link) {
  var url = "";
  if (typeof link === "string") url = link;
  else if (link && typeof link === "object") url = link.link || link.url || link.id || "";
  url = String(url || "");
  // AVDB 回落：外来链接按番号现搜现解，无精确匹配回空
  if (url && url.indexOf("javxxx.me") < 0 && url.indexOf("jx:") !== 0) {
    var code = jxx_extractCode(url);
    if (!code) return null;
    var found = await jxx_searchByCode(code);
    if (!found) return null;
    url = found;
  }
  var slugM = url.match(/\/video\/([a-z0-9\-]+)/i) || url.match(/^jx:([a-z0-9\-]+)/i);
  var slug = slugM ? slugM[1].toLowerCase() : "";
  if (!slug) {
    var code2 = jxx_extractCode(url);
    if (code2) {
      var f2 = await jxx_searchByCode(code2);
      if (f2) { url = f2; slug = (f2.match(/\/video\/([a-z0-9\-]+)/i) || [])[1] || ""; }
    }
  }
  if (!slug) return null;
  var detailUrl = jxx_HOST + "/video/" + slug + "/";
  var html = await jxx_getText(detailUrl, jxx_HOST + "/");
  if (!html) return null;
  var title = jxx_metaOf(html, "og:title") || jxx_stripTags((html.match(/<h1[^>]*>([\s\S]{0,200}?)<\/h1>/i) || [])[1] || "") || slug.toUpperCase();
  var cover = jxx_absUrl(jxx_metaOf(html, "og:image"), jxx_HOST);
  var desc = jxx_metaOf(html, "og:description");
  var dtext = jxx_stripTags((html.match(/movie-description[\s\S]{0,3000}/) || [""])[0] || "");
  var codeM = dtext.match(/Code:\s*([A-Za-z0-9\-]+)/i);
  var dateM = dtext.match(/Date:\s*([0-9\-]+)/i);
  var starM = dtext.match(/Pornstars:\s*(.+?)(?=\s(?:Tags|Studio|Code|Date|Time|Category|Categories|Director):|$)/i);
  var stars = [];
  if (starM) {
    stars = starM[1].split(/[,、]/).map(function (x) { return jxx_t(x); }).filter(Boolean).slice(0, 8);
  }
  var cats = jxx_taxLinks(html, "category");
  var tags = jxx_taxLinks(html, "tag");
  var studios = jxx_taxLinks(html, "studio");
  var genreItems = [];
  cats.forEach(function (x) { genreItems.push({ id: "cat:" + x.slug, title: x.name, link: "cat:" + x.slug }); });
  studios.forEach(function (x) { genreItems.push({ id: "studio:" + x.slug, title: x.name, link: "studio:" + x.slug }); });
  tags.slice(0, 20).forEach(function (x) { genreItems.push({ id: "tag:" + x.slug, title: x.name, link: "tag:" + x.slug }); });
  var peoples = stars.map(function (nm) { return { id: "actor:" + nm, title: nm, name: nm, link: "actor:" + nm, role: "演员" }; });
  var rows = await jxx_resolvePlay(detailUrl, html);
  var eps = jxx_rowsToEpisodes(rows, slug);
  var related = jxx_parseCards(html).filter(function (x) { return x.id !== "jx_" + slug; }).slice(0, 12);
  var metaLines = [];
  if (codeM) metaLines.push("番号：" + codeM[1].toUpperCase());
  if (dateM) metaLines.push("发行：" + dateM[1]);
  if (stars.length) metaLines.push("演员：" + stars.join("、"));
  if (studios.length) metaLines.push("片商：" + studios.map(function (x) { return x.name; }).join("、"));
  return {
    id: detailUrl,
    type: "detail",
    mediaType: "movie",
    title: title,
    link: detailUrl,
    posterPath: cover,
    coverUrl: cover,
    backdropPath: cover,
    description: (metaLines.join("\n") + (desc ? "\n" + desc : "")).trim(),
    releaseDate: dateM ? dateM[1] : "",
    genres: genreItems,
    peoples: peoples,
    episodes: eps,
    seasons: [{ seasonNumber: 1, title: "线路", name: "线路", episodes: eps }],
    relatedItems: related
  };
}

function jxx_extractCode(s) {
  var str = String(s || "").toUpperCase();
  var m = str.match(/FC2(?:-?PPV)?-?(\d{5,8})/);
  if (m) return "FC2-PPV-" + m[1];
  m = str.match(/\b([A-Z]{2,10})-(\d{2,8}[A-Z]?)\b/);
  if (m) return m[1] + "-" + m[2];
  m = str.match(/\/([A-Z]{2,10})(\d{3,5})\b/);
  if (m) return m[1] + "-" + m[2];
  return "";
}

async function jxx_searchByCode(code) {
  var items = await jxx_searchVideos({ keyword: code, page: 1 });
  var want = code.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (var i = 0; i < items.length; i++) {
    var sl = (items[i].link.match(/\/video\/([a-z0-9\-]+)/i) || [])[1] || "";
    if (sl.replace(/[^a-z0-9]/g, "") === want) return items[i].link;
  }
  return "";
}

// ---------- 播放（点播现铸）----------


// jxrelay 真地址（主模块 1.1.6 同步，2026-12-07）：详情只 GET、集带中转真地址，
// 不在详情 POST 现铸（与点播现铸撞站方 60 秒限流的教训）。
var jxx_JX_RELAY = "https://f4-sess-acme-a76e1.vercel.app/api/jxrelay";
function jxx_relayUrl(slug, ep, idx, varName) {
  var u = jxx_JX_RELAY + "?slug=" + encodeURIComponent(slug) + "&ep=" + (ep || 1) + "&idx=" + (idx || 0);
  if (varName) u += "&var=" + encodeURIComponent(varName);
  return u;
}
async function jxx_relayTiersOnce(slug, ep) {
  try {
    var r = await Widget.http.get(jxx_relayUrl(slug, ep, 0), { headers: { "User-Agent": jxx_UA, "Range": "bytes=0-8191" }, timeout: 15000 });
    var body = jxx_bodyOf(r);
    if (!body || body.indexOf("#EXTM3U") < 0) return [];
    if (body.indexOf("#EXT-X-STREAM-INF") < 0) return [{ h: 0, varName: "" }];
    var tiers = [];
    var lines = body.split("\n");
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].indexOf("#EXT-X-STREAM-INF") !== 0) continue;
      var rm = lines[i].match(/RESOLUTION=\d+x(\d+)/);
      var h = rm ? parseInt(rm[1], 10) : 0;
      var varName = "";
      for (var j = i + 1; j < lines.length; j++) {
        var s2 = lines[j].trim();
        if (!s2 || s2.charAt(0) === "#") continue;
        var vm = s2.match(/[?&]var=([^&]+)/);
        if (vm) varName = decodeURIComponent(vm[1]);
        break;
      }
      if (h > 0) tiers.push({ h: h, varName: varName });
    }
    tiers.sort(function (a, b) { return b.h - a.h; });
    var seen = {};
    return tiers.filter(function (x) { if (seen[x.h]) return false; seen[x.h] = 1; return true; });
  } catch (e) { return []; }
}
async function jxx_relayTiers(slug, ep) {
  for (var a = 0; a < 2; a++) { var t2 = await jxx_relayTiersOnce(slug, ep); if (t2.length) return t2; }
  return [];
}
async function jxx_relayMp4Ok(slug, ep) {
  try {
    var r = await Widget.http.get(jxx_relayUrl(slug, ep, 1), { headers: { "User-Agent": jxx_UA, "Range": "bytes=0-1023" }, timeout: 20000 });
    var st = r ? (r.status != null ? r.status : (r.statusCode || 0)) : 0;
    var pct = "";
    if (r && r.headers) pct = String(r.headers["content-type"] || r.headers["Content-Type"] || "");
    var body = jxx_bodyOf(r);
    return (st === 200 || st === 206) && body && body.indexOf("#EXTM3U") < 0 && (/video\//i.test(pct) || st === 206);
  } catch (e) { return false; }
}
async function jxx_relayRows(slug, html) {
  var scenes = [];
  try { scenes = jxx_parseScenes(html) || []; } catch (e) {}
  var rows = [];
  var jobs = (scenes.length > 1 ? scenes.slice(0, 6) : [{ ep: 1, name: "" }]);
  var per = await Promise.all(jobs.map(async function (sc) {
    var tiers = await jxx_relayTiers(slug, sc.ep);
    var mp4 = await jxx_relayMp4Ok(slug, sc.ep);
    return { sc: sc, tiers: tiers, mp4: mp4 };
  }));
  per.forEach(function (x) {
    var nm = x.sc.name || "";
    x.tiers.forEach(function (tr) {
      rows.push({ name: (nm ? nm + "·" : "") + (tr.h ? tr.h + "p" : "HLS"), url: jxx_relayUrl(slug, x.sc.ep, 0, tr.varName), playerType: "system", customHeaders: { "User-Agent": jxx_UA, "Referer": jxx_HOST + "/" } });
    });
    if (x.mp4) rows.push({ name: (nm ? nm + "·" : "") + "MP4", url: jxx_relayUrl(slug, x.sc.ep, 1), playerType: "system", customHeaders: { "User-Agent": jxx_UA, "Referer": jxx_HOST + "/" } });
  });
  return rows;
}

async function jxx_loadResource(link) {
  var id = "";
  if (typeof link === "string") id = link;
  else if (link && typeof link === "object") id = link.id || link.link || link.url || "";
  id = String(id || "");
  var m = id.match(/jx:([a-z0-9\-]+)@(\d+)@(\d+)/i);
  if (!m) {
    // 外来链接：按番号回落（聚合层 params 番号在 title 里，id 可能是外站详情 id）
    var code = jxx_extractCode(id) || aggCodeOf(link || {});
    if (!code) return [];
    var found = await jxx_searchByCode(code);
    if (!found) return [];
    var slugM = String(found).match(/\/video\/([a-z0-9\-]+)/i);
    if (slugM) {
      var slug2 = slugM[1].toLowerCase();
      var html2 = await jxx_getText(jxx_HOST + "/video/" + slug2 + "/", jxx_HOST + "/");
      var rrows = await jxx_relayRows(slug2, html2 || "");
      if (rrows.length) return rrows;
    }
    var d = await jxx_loadDetail(found);
    return d ? (d.episodes || []).map(function (e) { return { name: e.title || e.name || "播放", url: e.videoUrl || "", playerType: e.playerType || "system", customHeaders: e.customHeaders }; }).filter(function (e) { return e.url; }) : [];
  }
  var slug = m[1].toLowerCase();
  var wantEp = parseInt(m[2], 10) || 1;
  var wantIdx = parseInt(m[3], 10) || 0;
  var detailUrl = jxx_HOST + "/video/" + slug + "/";
  var html = await jxx_getText(detailUrl, jxx_HOST + "/");
  var rows = html ? await jxx_resolvePlay(detailUrl, html) : [];
  var eps = jxx_rowsToEpisodes(rows, slug);
  var picked = null;
  for (var i = 0; i < eps.length; i++) {
    if (eps[i].id === id) { picked = eps[i]; break; }
  }
  if (!picked) picked = eps[wantIdx] || eps[0];
  return picked ? [picked] : [];
}

