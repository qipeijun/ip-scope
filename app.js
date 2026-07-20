const API_URL = "https://api.ipapi.is/";

const elements = {
  form: document.querySelector("#lookup-form"),
  input: document.querySelector("#query-input"),
  lookupButton: document.querySelector("#lookup-button"),
  loading: document.querySelector("#loading-state"),
  error: document.querySelector("#error-state"),
  errorMessage: document.querySelector("#error-message"),
  retryButton: document.querySelector("#retry-button"),
  results: document.querySelector("#results"),
  resultKind: document.querySelector("#result-kind"),
  resultIp: document.querySelector("#result-ip"),
  resultOwner: document.querySelector("#result-owner"),
  copyQuery: document.querySelector("#copy-query"),
  verdict: document.querySelector("#verdict"),
  verdictTitle: document.querySelector("#verdict-title"),
  verdictNote: document.querySelector("#verdict-note"),
  summaryLocation: document.querySelector("#summary-location"),
  summaryCountry: document.querySelector("#summary-country"),
  summaryAsn: document.querySelector("#summary-asn"),
  summaryRoute: document.querySelector("#summary-route"),
  summaryType: document.querySelector("#summary-type"),
  summaryRegistry: document.querySelector("#summary-registry"),
  summaryTime: document.querySelector("#summary-time"),
  summaryTimezone: document.querySelector("#summary-timezone"),
  mapWrap: document.querySelector("#map-wrap"),
  mapEmpty: document.querySelector("#map-empty"),
  mapFrame: document.querySelector("#map-frame"),
  openMap: document.querySelector("#open-map"),
  latitude: document.querySelector("#latitude"),
  longitude: document.querySelector("#longitude"),
  accuracy: document.querySelector("#accuracy"),
  signalsGrid: document.querySelector("#signals-grid"),
  signalCount: document.querySelector("#signal-count"),
  companyDetails: document.querySelector("#company-details"),
  asnDetails: document.querySelector("#asn-details"),
  abuseDetails: document.querySelector("#abuse-details"),
  rawToggle: document.querySelector("#raw-toggle"),
  rawToggleLabel: document.querySelector("#raw-toggle-label"),
  rawPanel: document.querySelector("#raw-panel"),
  rawJson: document.querySelector("#raw-json"),
  copyJson: document.querySelector("#copy-json"),
  elapsedTime: document.querySelector("#elapsed-time"),
  toast: document.querySelector("#toast"),
};

const signalDefinitions = [
  { key: "is_datacenter", label: "数据中心", icon: "server", risk: false },
  { key: "is_proxy", label: "代理出口", icon: "waypoints", risk: true },
  { key: "is_vpn", label: "VPN 出口", icon: "shield", risk: true },
  { key: "is_tor", label: "Tor 节点", icon: "circle-dot-dashed", risk: true },
  { key: "is_abuser", label: "滥用记录", icon: "siren", risk: true },
  { key: "is_mobile", label: "移动网络", icon: "smartphone", risk: false },
  { key: "is_satellite", label: "卫星网络", icon: "satellite", risk: false },
  { key: "is_crawler", label: "网络爬虫", icon: "bot", risk: false },
  { key: "is_bogon", label: "Bogon 地址", icon: "ban", risk: true },
];

let lastQuery = "";
let currentData = null;
let toastTimer = null;

/** 将 ASN 数字统一显示为 AS12345，避免页面各处格式不一致。 */
function formatAsn(asn) {
  if (asn === undefined || asn === null || asn === "") return "--";
  const value = String(asn).toUpperCase();
  return value.startsWith("AS") ? value : `AS${value}`;
}

function valueOrDash(value) {
  return value === undefined || value === null || value === "" ? "--" : String(value);
}

function formatNetworkType(type) {
  const names = {
    hosting: "托管服务",
    isp: "互联网服务商",
    business: "商业网络",
    education: "教育网络",
    government: "政府网络",
    banking: "金融网络",
  };
  return names[type] || valueOrDash(type);
}

function formatTime(localTime) {
  if (!localTime) return "--:--";
  const match = String(localTime).match(/T(\d{2}:\d{2})/);
  return match ? match[1] : valueOrDash(localTime);
}

function isSignalActive(value) {
  return value !== false && value !== null && value !== undefined && value !== "";
}

function signalDetail(value) {
  if (value === undefined) return "无此字段";
  if (value === false || value === null || value === "") return "未识别";
  return typeof value === "string" ? value : "已识别";
}

/**
 * ipapi.is 的 IP 查询和 ASN 查询响应结构不同：
 * IP 查询将 ASN 放在 data.asn，ASN 查询本身就是顶层 ASN 对象。
 */
function createViewModel(data) {
  const isAsnQuery = !data.ip && ["number", "string"].includes(typeof data.asn);

  if (isAsnQuery) {
    return {
      isAsnQuery: true,
      identity: formatAsn(data.asn),
      asn: data,
      company: {
        name: data.org,
        domain: data.domain,
        type: data.type,
        abuser_score: data.abuser_score,
      },
      abuse: { email: data.abuse },
      location: {},
    };
  }

  return {
    isAsnQuery: false,
    identity: data.ip,
    asn: data.asn || {},
    company: data.company || {},
    abuse: data.abuse || {},
    location: data.location || {},
  };
}

/** 使用经纬度生成小范围 OSM 视图，地图只承担定位展示，不参与位置判断。 */
function buildMapUrls(latitude, longitude) {
  const span = 0.18;
  const bbox = [longitude - span, latitude - span, longitude + span, latitude + span]
    .map((value) => value.toFixed(6))
    .join(",");
  return {
    embed: `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${latitude}%2C${longitude}`,
    open: `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=11/${latitude}/${longitude}`,
  };
}

function createDetailRows(container, rows) {
  container.replaceChildren();
  rows.forEach(({ label, value, href }) => {
    const wrapper = document.createElement("div");
    wrapper.className = "detail-row";

    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");

    if (href && value && value !== "--") {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = value;
      description.append(link);
    } else {
      description.textContent = valueOrDash(value);
    }

    wrapper.append(term, description);
    container.append(wrapper);
  });
}

function renderSignals(data, isAsnQuery) {
  elements.signalsGrid.replaceChildren();
  let activeCount = 0;

  signalDefinitions.forEach((definition) => {
    const value = data[definition.key];
    const active = isSignalActive(value);
    if (active) activeCount += 1;

    const item = document.createElement("div");
    item.className = "signal";
    if (active) item.classList.add(definition.risk ? "signal-danger" : "signal-active");

    const top = document.createElement("div");
    const icon = document.createElement("i");
    icon.dataset.lucide = definition.icon;
    icon.setAttribute("aria-hidden", "true");
    const status = document.createElement("span");
    status.className = "signal-status";
    top.append(icon, status);

    const copy = document.createElement("div");
    const label = document.createElement("strong");
    label.textContent = definition.label;
    const detail = document.createElement("small");
    detail.textContent = signalDetail(value);
    copy.append(label, detail);

    item.append(top, copy);
    elements.signalsGrid.append(item);
  });

  elements.signalCount.textContent = isAsnQuery
    ? "ASN 不返回此项"
    : `${activeCount} / ${signalDefinitions.length} 命中`;
}

function renderVerdict(data, isAsnQuery) {
  elements.verdict.classList.toggle("verdict-asn", isAsnQuery);

  if (isAsnQuery) {
    const prefixCount = Array.isArray(data.prefixes) ? data.prefixes.length : 0;
    elements.verdict.classList.remove("verdict-risk");
    elements.verdictTitle.textContent = "ASN 路由信息";
    elements.verdictNote.textContent = `${prefixCount} 条公开 IP 前缀`;
    const icon = elements.verdict.querySelector("[data-lucide]");
    icon.dataset.lucide = "network";
    return;
  }

  const riskSignals = signalDefinitions.filter(
    (definition) => definition.risk && isSignalActive(data[definition.key]),
  );
  const hasRisk = riskSignals.length > 0;

  elements.verdict.classList.toggle("verdict-risk", hasRisk);
  elements.verdictTitle.textContent = hasRisk
    ? `发现 ${riskSignals.length} 项风险信号`
    : "未发现高风险信号";
  elements.verdictNote.textContent = hasRisk
    ? riskSignals.map((item) => item.label).join(" · ")
    : "基于接口返回标记";

  const icon = elements.verdict.querySelector("[data-lucide]");
  icon.dataset.lucide = hasRisk ? "shield-alert" : "shield-check";
}

function renderMap(location) {
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);

  elements.mapWrap.hidden = !hasCoordinates;
  elements.mapEmpty.hidden = hasCoordinates;
  elements.openMap.hidden = !hasCoordinates;

  if (!hasCoordinates) {
    elements.mapFrame.removeAttribute("src");
    return;
  }

  const urls = buildMapUrls(latitude, longitude);
  elements.mapFrame.src = urls.embed;
  elements.openMap.href = urls.open;
  elements.latitude.textContent = latitude.toFixed(5);
  elements.longitude.textContent = longitude.toFixed(5);
  elements.accuracy.textContent = valueOrDash(location.accuracy);
}

function renderDetails(viewModel) {
  const { company, asn, abuse, isAsnQuery } = viewModel;
  const prefixSummary = isAsnQuery && Array.isArray(asn.prefixes)
    ? `${asn.prefixes[0] || "--"} 等 ${asn.prefixes.length} 条`
    : asn.route;

  createDetailRows(elements.companyDetails, [
    { label: "公司", value: company.name },
    { label: "域名", value: company.domain, href: company.domain ? `https://${company.domain}` : "" },
    { label: "类型", value: formatNetworkType(company.type) },
    { label: "网络范围", value: company.network },
    { label: "滥用评分", value: company.abuser_score },
  ]);

  createDetailRows(elements.asnDetails, [
    { label: "ASN", value: formatAsn(asn.asn) },
    { label: isAsnQuery ? "IP 前缀" : "路由", value: prefixSummary },
    { label: "组织", value: asn.org },
    { label: "描述", value: asn.descr },
    { label: "注册时间", value: asn.created },
  ]);

  createDetailRows(elements.abuseDetails, [
    { label: "联系人", value: abuse.name },
    { label: "邮箱", value: abuse.email, href: abuse.email ? `mailto:${abuse.email}` : "" },
    { label: "电话", value: abuse.phone, href: abuse.phone ? `tel:${abuse.phone}` : "" },
    { label: "地址", value: abuse.address },
  ]);
}

function renderResult(data, scrollToResults) {
  const viewModel = createViewModel(data);
  const { asn, company, location, isAsnQuery, identity } = viewModel;

  currentData = data;
  elements.resultKind.textContent = isAsnQuery ? "AUTONOMOUS SYSTEM" : "IP ADDRESS";
  elements.resultIp.textContent = identity;
  elements.resultOwner.textContent = company.name || asn.org || asn.descr || "归属信息未提供";

  elements.summaryLocation.textContent = isAsnQuery
    ? "ASN 注册信息"
    : location.city || location.state || "未提供";
  elements.summaryCountry.textContent = isAsnQuery
    ? valueOrDash(asn.country?.toUpperCase())
    : [location.state, location.country].filter(Boolean).join(", ") || "--";
  elements.summaryAsn.textContent = formatAsn(asn.asn);
  elements.summaryRoute.textContent = isAsnQuery && Array.isArray(asn.prefixes)
    ? `${asn.prefixes.length} 条 IP 前缀`
    : valueOrDash(asn.route);
  elements.summaryType.textContent = formatNetworkType(company.type || asn.type);
  elements.summaryRegistry.textContent = `${valueOrDash(data.rir || asn.rir)} · ${valueOrDash(company.netname)}`;
  elements.summaryTime.textContent = isAsnQuery ? "不适用" : formatTime(location.local_time);
  elements.summaryTimezone.textContent = isAsnQuery
    ? "ASN 不包含时区"
    : location.timezone
    ? `${location.timezone} ${valueOrDash(location.utcoffset)}`
    : "--";

  renderVerdict(data, isAsnQuery);
  renderSignals(data, isAsnQuery);
  renderMap(location);
  renderDetails(viewModel);

  elements.rawJson.textContent = JSON.stringify(data, null, 2);
  elements.elapsedTime.textContent = `${valueOrDash(data.elapsed_ms)} ms`;
  elements.error.hidden = true;
  elements.loading.hidden = true;
  elements.results.hidden = false;
  if (scrollToResults) {
    elements.results.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  refreshIcons();
}

function setLoading(isLoading) {
  elements.lookupButton.disabled = isLoading;
  elements.loading.hidden = !isLoading;
  if (isLoading) {
    elements.error.hidden = true;
    elements.results.hidden = true;
  }
}

function showError(message) {
  elements.loading.hidden = true;
  elements.results.hidden = true;
  elements.errorMessage.textContent = message;
  elements.error.hidden = false;
}

/**
 * 查询指定 IP/ASN。查询值为空时不添加 q 参数，由服务端识别当前公网出口 IP。
 */
async function lookup(query = "", scrollToResults = true) {
  const normalizedQuery = query.trim();
  lastQuery = normalizedQuery;
  setLoading(true);

  try {
    const url = new URL(API_URL);
    if (normalizedQuery) url.searchParams.set("q", normalizedQuery);

    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`接口返回 HTTP ${response.status}`);

    const data = await response.json();
    if (data.error) throw new Error(data.error);
    renderResult(data, scrollToResults);
  } catch (error) {
    const message = error instanceof TypeError
      ? "无法连接查询服务，请检查网络或浏览器跨域限制。"
      : error.message;
    showError(message);
  } finally {
    elements.lookupButton.disabled = false;
  }
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, 1800);
}

async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMessage);
  } catch {
    showToast("复制失败，请手动复制");
  }
}

function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  lookup(elements.input.value);
});

document.querySelectorAll("[data-query]").forEach((button) => {
  button.addEventListener("click", () => {
    elements.input.value = button.dataset.query;
    lookup(button.dataset.query);
  });
});

elements.retryButton.addEventListener("click", () => lookup(lastQuery));
elements.copyQuery.addEventListener("click", () => copyText(elements.resultIp.textContent, "查询值已复制"));
elements.copyJson.addEventListener("click", () => {
  if (currentData) copyText(JSON.stringify(currentData, null, 2), "JSON 已复制");
});

elements.rawToggle.addEventListener("click", () => {
  const willOpen = elements.rawPanel.hidden;
  elements.rawPanel.hidden = !willOpen;
  elements.rawToggle.setAttribute("aria-expanded", String(willOpen));
  elements.rawToggleLabel.textContent = willOpen ? "收起原始数据" : "查看原始数据";
  if (willOpen) elements.rawPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

refreshIcons();
lookup("", false);
