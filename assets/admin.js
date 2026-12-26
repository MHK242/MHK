"use strict";

const OWNER = "MHK242";
const REPO = "MHK";
const BRANCH = "main";

const API_ROOT = "https://api.github.com";
const CONTENT_ENDPOINT = `/repos/${OWNER}/${REPO}/contents/content.json`;
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));

let accessToken = null;
let currentContent = null;
let currentSha = null;
let idleTimer = null;
let fieldSequence = 0;

function setNotice(element, message, type) {
  element.textContent = message;
  element.className = `notice show ${type}`;
}

function clearNotice(element) {
  element.textContent = "";
  element.className = "notice";
}

function apiError(response, operation) {
  if (response.status === 401) {
    return new Error("توکن اشتباه، منقضی یا لغوشده است. یک توکن معتبر وارد کنید.");
  }
  if (response.status === 403 && response.headers.get("X-RateLimit-Remaining") === "0") {
    return new Error("محدودیت موقت درخواست‌های GitHub تمام شده است. کمی بعد دوباره تلاش کنید.");
  }
  if (response.status === 403) {
    return new Error("GitHub دسترسی را رد کرد. دسترسی Contents و مجوز مخزن را بررسی کنید.");
  }
  if (response.status === 404) {
    return new Error(`مخزن ${OWNER}/${REPO} یا فایل content.json در شاخهٔ ${BRANCH} پیدا نشد؛ نام مخزن و دسترسی توکن را بررسی کنید.`);
  }
  if (operation === "save" && response.status === 409) {
    return new Error("تعارض نسخه: content.json در GitHub از زمان بارگذاری تغییر کرده است. هیچ تغییری بازنویسی نشد؛ خارج شوید و دوباره وارد شوید.");
  }
  if (operation === "save" && response.status === 422) {
    return new Error("GitHub ذخیره را نپذیرفت و فایل بازنویسی نشد. مجوز Contents، شاخه و اعتبار محتوای فایل را بررسی کنید.");
  }
  return new Error(`درخواست GitHub با خطای HTTP ${response.status} انجام نشد.`);
}

async function githubRequest(path, method = "GET", operation = "load", body = null) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${accessToken}`,
    "X-GitHub-Api-Version": "2022-11-28"
  };
  const options = {
    method,
    headers,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer"
  };
  if (body !== null) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_ROOT}${path}`, options);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("اتصال به GitHub برقرار نشد. اینترنت، فیلترشکن یا مسدود نبودن api.github.com را بررسی کنید.");
    }
    throw error;
  }
  if (!response.ok) throw apiError(response, operation);
  return response.json();
}

function decodeBase64Utf8(value) {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireString(value, label) {
  if (typeof value !== "string") throw new Error(`فیلد «${label}» باید متن باشد.`);
}

function requireWebUrl(value, label) {
  requireString(value, label);
  if (value === "") return;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`نشانی «${label}» معتبر نیست؛ آن را خالی بگذارید یا یک نشانی کامل وارد کنید.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`نشانی «${label}» فقط می‌تواند از http یا https استفاده کند.`);
  }
}

function validateContent(data) {
  if (!isRecord(data)) throw new Error("ساختار content.json باید یک شیء JSON باشد.");
  if (!isRecord(data.profile)) throw new Error("بخش profile در content.json معتبر نیست.");
  for (const key of ["name", "fullName", "title", "intro", "about", "avatar"]) {
    requireString(data.profile[key], `پروفایل: ${key}`);
  }
  requireWebUrl(data.profile.avatar, "تصویر پروفایل");
  if (typeof data.profile.showAvatar !== "boolean") throw new Error("گزینهٔ نمایش تصویر پروفایل باید روشن یا خاموش باشد.");

  if (!isRecord(data.settings)) throw new Error("بخش settings در content.json معتبر نیست.");
  requireString(data.settings.footerText, "متن فوتر");
  for (const key of ["showProjects", "showInterests", "showSocials"]) {
    if (typeof data.settings[key] !== "boolean") throw new Error(`تنظیم ${key} باید روشن یا خاموش باشد.`);
  }

  for (const [key, label] of [["projects", "پروژه‌ها"], ["interests", "علایق"], ["socials", "شبکه‌های اجتماعی"]]) {
    if (!Array.isArray(data[key])) throw new Error(`بخش ${label} باید یک فهرست باشد.`);
  }
  data.projects.forEach((project, index) => {
    const label = `پروژهٔ ${index + 1}`;
    if (!isRecord(project)) throw new Error(`${label} معتبر نیست.`);
    for (const key of ["id", "title", "description", "goal", "learning", "icon", "image", "status", "updatedAt", "link", "github"]) {
      requireString(project[key], `${label}: ${key}`);
    }
    requireWebUrl(project.image, `${label}: تصویر`);
    requireWebUrl(project.link, `${label}: لینک پروژه`);
    requireWebUrl(project.github, `${label}: لینک GitHub`);
    if (typeof project.showImage !== "boolean" || typeof project.featured !== "boolean") {
      throw new Error(`گزینه‌های نمایش تصویر و منتخب بودن برای ${label} باید روشن یا خاموش باشند.`);
    }
    if (!Array.isArray(project.technologies) || project.technologies.some((item) => typeof item !== "string")) {
      throw new Error(`فهرست فناوری‌های ${label} باید شامل متن باشد.`);
    }
  });
  data.interests.forEach((interest, index) => {
    if (!isRecord(interest)) throw new Error(`علاقه‌مندی ${index + 1} معتبر نیست.`);
    for (const key of ["id", "title", "description"]) requireString(interest[key], `علاقه‌مندی ${index + 1}: ${key}`);
  });
  data.socials.forEach((social, index) => {
    if (!isRecord(social)) throw new Error(`لینک اجتماعی ${index + 1} معتبر نیست.`);
    for (const key of ["id", "name", "url"]) requireString(social[key], `لینک اجتماعی ${index + 1}: ${key}`);
    requireWebUrl(social.url, `لینک اجتماعی ${index + 1}`);
    if (typeof social.active !== "boolean") throw new Error(`وضعیت لینک اجتماعی ${index + 1} باید روشن یا خاموش باشد.`);
  });
}

function readContentFile(file) {
  if (!isRecord(file) || file.type !== "file" || file.path !== "content.json" || typeof file.sha !== "string") {
    throw new Error("GitHub پاسخ نامعتبر برای content.json برگرداند.");
  }
  if (file.encoding !== "base64" || typeof file.content !== "string") {
    throw new Error("محتوای content.json با قالب پشتیبانی‌شده دریافت نشد.");
  }
  let data;
  try {
    data = JSON.parse(decodeBase64Utf8(file.content));
  } catch {
    throw new Error("خواندن JSON یا رمزگشایی UTF-8 فایل content.json ناموفق بود.");
  }
  validateContent(data);
  return { data, sha: file.sha };
}

function makeField(parent, labelText, value, options = {}) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";
  const label = document.createElement("label");
  const input = document.createElement(options.multiline ? "textarea" : "input");
  const id = `admin-field-${fieldSequence += 1}`;

  label.textContent = labelText;
  label.htmlFor = id;
  input.id = id;
  input.className = options.multiline ? "textarea" : "input";
  input.dataset.field = options.field;
  if (options.multiline) {
    input.value = value;
  } else if (options.type === "checkbox") {
    input.type = "checkbox";
    input.checked = value;
  } else {
    input.type = "text";
    input.value = value;
    input.autocomplete = "off";
  }

  wrapper.append(label, input);
  parent.append(wrapper);
  return input;
}

function makeEditorItem(parent, title, sourceIndex, className, removeLabel, onRemove) {
  const item = document.createElement("article");
  item.className = `editor-item ${className}`;
  if (sourceIndex !== null) item.dataset.sourceIndex = String(sourceIndex);

  const heading = document.createElement("h3");
  heading.textContent = title;
  item.append(heading);

  const removeButton = document.createElement("button");
  removeButton.className = "btn btn-danger";
  removeButton.type = "button";
  removeButton.textContent = removeLabel;
  removeButton.addEventListener("click", onRemove);
  item.append(removeButton);
  parent.append(item);
  return item;
}

function addProfileEditor(data) {
  const editor = $("#profileEditor");
  const item = document.createElement("section");
  item.className = "editor-item";
  const fields = [
    ["name", "نام نمایشی", false],
    ["fullName", "نام کامل", false],
    ["title", "عنوان", false],
    ["intro", "متن معرفی", true],
    ["about", "درباره من", true],
    ["avatar", "نشانی تصویر پروفایل", false]
  ];
  fields.forEach(([key, label, multiline]) => makeField(item, label, data[key], { field: key, multiline }));
  makeField(item, "نمایش تصویر پروفایل", data.showAvatar, { field: "showAvatar", type: "checkbox" });
  editor.append(item);
}

function addSettingsEditor(data) {
  const editor = $("#settingsEditor");
  const item = document.createElement("section");
  item.className = "editor-item";
  makeField(item, "متن فوتر", data.footerText, { field: "footerText", multiline: true });
  makeField(item, "نمایش پروژه‌ها", data.showProjects, { field: "showProjects", type: "checkbox" });
  makeField(item, "نمایش علایق", data.showInterests, { field: "showInterests", type: "checkbox" });
  makeField(item, "نمایش شبکه‌های اجتماعی", data.showSocials, { field: "showSocials", type: "checkbox" });
  editor.append(item);
}

function addProjectEditor(project, sourceIndex = null) {
  const editor = $("#projectsEditor");
  const item = makeEditorItem(
    editor,
    project.title || "پروژهٔ جدید",
    sourceIndex,
    "project-editor",
    "حذف پروژه",
    () => {
      if (window.confirm("این پروژه از محتوای ذخیره‌شده حذف شود؟")) item.remove();
    }
  );
  const fields = [
    ["id", "شناسه"],
    ["title", "عنوان"],
    ["description", "توضیحات"],
    ["goal", "هدف پروژه"],
    ["learning", "موارد تمرین‌شده"],
    ["icon", "نماد"],
    ["image", "نشانی تصویر"],
    ["technologies", "فناوری‌ها (با ویرگول جدا کنید)"],
    ["status", "وضعیت"],
    ["updatedAt", "آخرین به‌روزرسانی"],
    ["link", "لینک پروژه"],
    ["github", "لینک GitHub"]
  ];
  fields.forEach(([key, label]) => {
    const value = key === "technologies" ? project[key].join(", ") : project[key];
    makeField(item, label, value, { field: key, multiline: ["description", "goal", "learning"].includes(key) });
  });
  makeField(item, "نمایش تصویر", project.showImage, { field: "showImage", type: "checkbox" });
  makeField(item, "پروژهٔ منتخب", project.featured, { field: "featured", type: "checkbox" });
}

function addInterestEditor(interest, sourceIndex = null) {
  const editor = $("#interestsEditor");
  const item = makeEditorItem(
    editor,
    interest.title || "علاقه‌مندی جدید",
    sourceIndex,
    "interest-editor",
    "حذف علاقه‌مندی",
    () => {
      if (window.confirm("این علاقه‌مندی از محتوای ذخیره‌شده حذف شود؟")) item.remove();
    }
  );
  makeField(item, "شناسه", interest.id, { field: "id" });
  makeField(item, "عنوان", interest.title, { field: "title" });
  makeField(item, "توضیحات", interest.description, { field: "description", multiline: true });
}

function addSocialEditor(social, sourceIndex = null) {
  const editor = $("#socialsEditor");
  const item = makeEditorItem(
    editor,
    social.name || "لینک جدید",
    sourceIndex,
    "social-editor",
    "حذف لینک",
    () => {
      if (window.confirm("این لینک از محتوای ذخیره‌شده حذف شود؟")) item.remove();
    }
  );
  makeField(item, "شناسه", social.id, { field: "id" });
  makeField(item, "نام شبکه", social.name, { field: "name" });
  makeField(item, "نشانی لینک", social.url, { field: "url" });
  makeField(item, "فعال", social.active, { field: "active", type: "checkbox" });
}

function renderEditors(data) {
  $("#profileEditor").replaceChildren();
  $("#settingsEditor").replaceChildren();
  $("#projectsEditor").replaceChildren();
  $("#interestsEditor").replaceChildren();
  $("#socialsEditor").replaceChildren();

  addProfileEditor(data.profile);
  addSettingsEditor(data.settings);
  data.projects.forEach((project, index) => addProjectEditor(project, index));
  data.interests.forEach((interest, index) => addInterestEditor(interest, index));
  data.socials.forEach((social, index) => addSocialEditor(social, index));
}

function readField(parent, key) {
  const field = $(`[data-field="${key}"]`, parent);
  return field.type === "checkbox" ? field.checked : field.value.trim();
}

function originalItem(draft, item) {
  if (!item.hasAttribute("data-source-index")) return {};
  const index = Number(item.dataset.sourceIndex);
  const collection = item.classList.contains("project-editor")
    ? draft.projects
    : item.classList.contains("interest-editor")
      ? draft.interests
      : draft.socials;
  return collection[index];
}

function collectContent() {
  const draft = JSON.parse(JSON.stringify(currentContent));
  const profileEditor = $("#profileEditor");
  const settingsEditor = $("#settingsEditor");
  const profile = $(".editor-item", profileEditor);
  const settings = $(".editor-item", settingsEditor);

  draft.profile = { ...draft.profile };
  for (const key of ["name", "fullName", "title", "intro", "about", "avatar", "showAvatar"]) {
    draft.profile[key] = readField(profile, key);
  }

  draft.settings = { ...draft.settings };
  for (const key of ["footerText", "showProjects", "showInterests", "showSocials"]) {
    draft.settings[key] = readField(settings, key);
  }

  draft.projects = $$(".project-editor", $("#projectsEditor")).map((item) => {
    const project = { ...originalItem(draft, item) };
    for (const key of ["id", "title", "description", "goal", "learning", "icon", "image", "status", "updatedAt", "link", "github", "showImage", "featured"]) {
      project[key] = readField(item, key);
    }
    project.technologies = readField(item, "technologies")
      .split(",")
      .map((technology) => technology.trim())
      .filter(Boolean);
    return project;
  });

  draft.interests = $$(".interest-editor", $("#interestsEditor")).map((item) => ({
    ...originalItem(draft, item),
    id: readField(item, "id"),
    title: readField(item, "title"),
    description: readField(item, "description")
  }));

  draft.socials = $$(".social-editor", $("#socialsEditor")).map((item) => ({
    ...originalItem(draft, item),
    id: readField(item, "id"),
    name: readField(item, "name"),
    url: readField(item, "url"),
    active: readField(item, "active")
  }));
  return draft;
}

function clearEditors() {
  for (const selector of ["#profileEditor", "#settingsEditor", "#projectsEditor", "#interestsEditor", "#socialsEditor"]) {
    $(selector).replaceChildren();
  }
}

function logout(message = "از پنل خارج شدید.") {
  accessToken = null;
  currentContent = null;
  currentSha = null;
  if (idleTimer !== null) window.clearTimeout(idleTimer);
  idleTimer = null;
  $("#loginForm").reset();
  clearEditors();
  $("#saveContentBtn").disabled = true;
  $("#adminView").classList.add("hidden");
  $("#loginView").classList.remove("hidden");
  clearNotice($("#adminNotice"));
  setNotice($("#loginNotice"), message, "success");
}

function resetIdleTimer() {
  if (!accessToken) return;
  if (idleTimer !== null) window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => logout("پس از ۱۵ دقیقه بی‌کاری، برای امنیت از پنل خارج شدید."), IDLE_TIMEOUT_MS);
}

async function handleLogin(event) {
  event.preventDefault();
  clearNotice($("#loginNotice"));
  accessToken = $("#tokenInput").value.trim();
  $("#tokenInput").value = "";
  if (!accessToken) {
    setNotice($("#loginNotice"), "توکن را وارد کنید.", "error");
    return;
  }

  const loginButton = $("#loginButton");
  loginButton.disabled = true;
  setNotice($("#loginNotice"), "در حال بررسی حساب و دسترسی مخزن…", "success");
  try {
    const user = await githubRequest("/user");
    if (!isRecord(user) || typeof user.login !== "string" || user.login.toLowerCase() !== OWNER.toLowerCase()) {
      throw new Error(`این توکن متعلق به مالک ${OWNER} نیست.`);
    }
    const file = await githubRequest(`${CONTENT_ENDPOINT}?ref=${encodeURIComponent(BRANCH)}`);
    const loaded = readContentFile(file);
    currentContent = loaded.data;
    currentSha = loaded.sha;
    renderEditors(currentContent);
    $("#loginView").classList.add("hidden");
    $("#adminView").classList.remove("hidden");
    $("#saveContentBtn").disabled = false;
    clearNotice($("#loginNotice"));
    setNotice($("#adminNotice"), `به ${OWNER}/${REPO} وارد شدید.`, "success");
    resetIdleTimer();
  } catch (error) {
    accessToken = null;
    currentContent = null;
    currentSha = null;
    setNotice($("#loginNotice"), error instanceof Error ? error.message : "ورود انجام نشد.", "error");
  } finally {
    loginButton.disabled = false;
  }
}

async function saveContent() {
  const saveButton = $("#saveContentBtn");
  let draft;
  let serialized;
  try {
    draft = collectContent();
    validateContent(draft);
    serialized = JSON.stringify(draft, null, 2);
  } catch (error) {
    setNotice($("#adminNotice"), error instanceof Error ? error.message : "اعتبارسنجی محتوا ناموفق بود.", "error");
    return;
  }
  if (!window.confirm("محتوای content.json در مخزن MHK و شاخهٔ main ذخیره شود؟")) return;

  saveButton.disabled = true;
  setNotice($("#adminNotice"), "در حال ذخیره در GitHub…", "success");
  try {
    const result = await githubRequest(CONTENT_ENDPOINT, "PUT", "save", {
      message: "Update site content via admin panel",
      content: encodeBase64Utf8(serialized),
      sha: currentSha,
      branch: BRANCH
    });
    if (!isRecord(result.content) || typeof result.content.sha !== "string") {
      throw new Error("پاسخ GitHub فاقد SHA جدید بود؛ وضعیت ذخیره را در مخزن بررسی کنید.");
    }
    currentContent = draft;
    currentSha = result.content.sha;
    renderEditors(currentContent);
    setNotice($("#adminNotice"), "محتوا با موفقیت در GitHub ذخیره شد. انتشار سایت ممکن است چند دقیقه زمان ببرد.", "success");
    resetIdleTimer();
  } catch (error) {
    setNotice($("#adminNotice"), error instanceof Error ? error.message : "ذخیره در GitHub ناموفق بود.", "error");
  } finally {
    saveButton.disabled = accessToken === null;
  }
}

function activateSection(button) {
  const target = button.dataset.adminTab;
  $$(".admin-tab").forEach((tab) => {
    const active = tab === button;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  $$(".admin-section").forEach((section) => section.classList.toggle("active", section.id === target));
}

function newProject() {
  const id = `p-${Date.now()}`;
  addProjectEditor({
    id,
    title: "",
    description: "",
    goal: "",
    learning: "",
    icon: "◌",
    image: "",
    showImage: false,
    technologies: [],
    status: "در حال توسعه",
    updatedAt: "",
    link: "",
    github: "",
    featured: false
  });
}

function newInterest() {
  addInterestEditor({ id: `i-${Date.now()}`, title: "", description: "" });
}

function newSocial() {
  addSocialEditor({ id: `s-${Date.now()}`, name: "", url: "", active: false });
}

function startAdmin() {
  $("#loginForm").addEventListener("submit", handleLogin);
  $("#saveContentBtn").addEventListener("click", saveContent);
  $("#logoutBtn").addEventListener("click", () => logout());
  $("#addProjectBtn").addEventListener("click", newProject);
  $("#addInterestBtn").addEventListener("click", newInterest);
  $("#addSocialBtn").addEventListener("click", newSocial);
  $$(".admin-tab").forEach((button) => button.addEventListener("click", () => activateSection(button)));

  for (const eventName of ["pointerdown", "keydown", "touchstart", "scroll"]) {
    document.addEventListener(eventName, resetIdleTimer, { passive: true });
  }
}

startAdmin();
