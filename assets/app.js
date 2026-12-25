"use strict";

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));

let siteContent = null;
let adminContent = null;
let contactsCache = [];
let adminDataLoaded = false;

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "خطا در ارتباط با سرور");
  }

  return data;
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value || "";
}

/* ---------- Public site ---------- */

function setupMotion() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  if (!reduceMotion && finePointer) {
    document.addEventListener("mousemove", (event) => {
      const x = (event.clientX / window.innerWidth) * 100;
      const y = (event.clientY / window.innerHeight) * 100;
      document.body.style.setProperty("--mouse-x", `${x}%`);
      document.body.style.setProperty("--mouse-y", `${y}%`);
    });

    $$(".card").forEach((card) => {
      card.addEventListener("mousemove", (event) => {
        const rect = card.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 100;
        const y = ((event.clientY - rect.top) / rect.height) * 100;
        card.style.setProperty("--card-x", `${x}%`);
        card.style.setProperty("--card-y", `${y}%`);
      });
    });
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );

  $$(".reveal").forEach((el) => observer.observe(el));
}

function setupNav() {
  const toggle = $(".menu-toggle");
  const links = $(".nav-links");

  if (toggle && links) {
    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });

    $$(".nav-links a").forEach((link) => {
      link.addEventListener("click", () => {
        links.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  const current = location.pathname.split("/").pop() || "index.html";
  $$(".nav-links a").forEach((link) => {
    const href = (link.getAttribute("href") || "").split("#")[0];
    if (href === current) link.classList.add("active");
  });
}

function projectCard(project) {
  const techs = (project.technologies || [])
    .map((tech) => `<span class="tag">${escapeHtml(tech)}</span>`)
    .join("");

  const links = [
    project.link ? `<a class="card-link" href="${escapeHtml(project.link)}" target="_blank" rel="noopener">مشاهده پروژه</a>` : "",
    project.github ? `<a class="card-link" href="${escapeHtml(project.github)}" target="_blank" rel="noopener">مخزن GitHub</a>` : ""
  ]
    .filter(Boolean)
    .join("");

  const hasImage = project.showImage && project.image;

  return `
    <article class="card project-card reveal">
      ${
        hasImage
          ? `<div class="project-image-wrap">
              <img class="project-image" src="${escapeHtml(project.image)}" alt="${escapeHtml(project.title)}" loading="lazy">
            </div>`
          : `<div class="project-placeholder">
              <div class="project-icon">${escapeHtml(project.icon || "◌")}</div>
              <span>تصویر پروژه بعداً از پنل مدیریت قابل افزودن است</span>
            </div>`
      }

      <div class="project-content">
        <div class="project-topline">
          <span class="tag status">${escapeHtml(project.status || "در حال توسعه")}</span>
          ${project.updatedAt ? `<span class="tag">آخرین به‌روزرسانی: ${escapeHtml(project.updatedAt)}</span>` : ""}
        </div>

        <h3>${escapeHtml(project.title)}</h3>
        <p>${escapeHtml(project.description)}</p>

        ${
          project.goal
            ? `<div class="project-detail">
                <strong>هدف پروژه</strong>
                <p>${escapeHtml(project.goal)}</p>
              </div>`
            : ""
        }

        ${
          project.learning
            ? `<div class="project-detail">
                <strong>چیزی که در این پروژه تمرین می‌شود</strong>
                <p>${escapeHtml(project.learning)}</p>
              </div>`
            : ""
        }

        ${techs ? `<div class="tags">${techs}</div>` : ""}
        ${links ? `<div class="card-links">${links}</div>` : ""}
      </div>
    </article>
  `;
}

function interestCard(interest) {
  return `
    <article class="card reveal">
      <div class="project-icon">✦</div>
      <h3>${escapeHtml(interest.title)}</h3>
      <p>${escapeHtml(interest.description)}</p>
    </article>
  `;
}

function socialLinks(socials) {
  return (socials || [])
    .filter((item) => item.active && item.url)
    .map((item) => `<a class="social-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.name)}</a>`)
    .join("");
}

function renderAvatar(profile) {
  $$("[data-profile-avatar-box]").forEach((box) => {
    if (profile.showAvatar && profile.avatar) {
      box.innerHTML = `<img class="profile-avatar" src="${escapeHtml(profile.avatar)}" alt="${escapeHtml(profile.fullName || profile.name)}" loading="lazy">`;
    } else {
      box.innerHTML = `<div class="profile-avatar-placeholder">MHK</div>`;
    }
  });
}

async function loadPublicContent() {
  const response = await fetch("/content.json");
  if (!response.ok) throw new Error("خطا در دریافت اطلاعات سایت");
  siteContent = await response.json();

  const profile = siteContent.profile || {};
  const settings = siteContent.settings || {};

  setText("[data-profile-name]", profile.name);
  setText("[data-profile-fullname]", profile.fullName);
  setText("[data-profile-title]", profile.title);
  setText("[data-profile-intro]", profile.intro);
  setText("[data-profile-about]", profile.about);
  setText("[data-footer-text]", settings.footerText);

  renderAvatar(profile);

  const allProjects = siteContent.projects || [];
  const featuredProjects = allProjects.filter((p) => p.featured);
  const interests = siteContent.interests || [];
  const socials = siteContent.socials || [];

  const featuredBox = $("#featuredProjects");
  if (featuredBox) {
    featuredBox.innerHTML = (featuredProjects.length ? featuredProjects : allProjects).map(projectCard).join("")
      || `<p class="muted">هنوز پروژه‌ای ثبت نشده است.</p>`;
  }

  const projectsBox = $("#projectsList");
  if (projectsBox) {
    projectsBox.innerHTML = allProjects.map(projectCard).join("")
      || `<p class="muted">هنوز پروژه‌ای ثبت نشده است.</p>`;
  }

  const interestsBox = $("#interestsList");
  if (interestsBox) {
    interestsBox.innerHTML = interests.map(interestCard).join("")
      || `<p class="muted">هنوز موردی ثبت نشده است.</p>`;
  }

  const socialsBox = $("#socialLinks");
  if (socialsBox) socialsBox.innerHTML = socialLinks(socials);

  const footerSocials = $("#footerSocialLinks");
  if (footerSocials) footerSocials.innerHTML = socialLinks(socials);

  if (settings.showProjects === false) $$(".projects-section").forEach((el) => el.classList.add("hidden"));
  if (settings.showInterests === false) $$(".interests-section").forEach((el) => el.classList.add("hidden"));
  if (settings.showSocials === false) $$(".socials-section").forEach((el) => el.classList.add("hidden"));

  setupMotion();
}

function setupContactForm() {
  const form = $("#contactForm");
  const notice = $("#contactNotice");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const payload = Object.fromEntries(new FormData(form).entries());
    const submitBtn = form.querySelector('button[type="submit"]');

    notice.className = "notice";
    notice.textContent = "";
    if (submitBtn) submitBtn.disabled = true;

    try {
      const result = await api("/api/contact", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      notice.className = "notice success show";
      notice.textContent = result.message;
      form.reset();
    } catch (error) {
      notice.className = "notice error show";
      notice.textContent = error.message;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

/* ---------- Admin ---------- */

function setupLogin() {
  const form = $("#loginForm");
  const notice = $("#loginNotice");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const payload = Object.fromEntries(new FormData(form).entries());
    const submitBtn = form.querySelector('button[type="submit"]');

    if (submitBtn) submitBtn.disabled = true;

    try {
      const result = await api("/api/admin/login", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      notice.className = "notice success show";
      notice.textContent = result.message;
      setTimeout(() => location.reload(), 400);
    } catch (error) {
      notice.className = "notice error show";
      notice.textContent = error.message;
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function adminNotify(message, type = "success") {
  const box = $("#adminNotice");
  if (!box) return;
  box.className = `notice ${type} show`;
  box.textContent = message;
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function initAdmin() {
  if (!document.body.classList.contains("admin-body")) return;

  let me;
  try {
    me = await api("/api/admin/me");
  } catch {
    me = { loggedIn: false };
  }

  const loginView = $("#loginView");
  const adminView = $("#adminView");

  if (!me.loggedIn) {
    loginView.classList.remove("hidden");
    adminView.classList.add("hidden");
    setupLogin();
    return;
  }

  loginView.classList.add("hidden");
  adminView.classList.remove("hidden");

  setupAdminTabs();
  setupAdminActions();

  try {
    await loadAdminData();
  } catch (error) {
    adminNotify(`خطا در بارگذاری اطلاعات: ${error.message}`, "error");
  }
}

function setupAdminTabs() {
  $$(".admin-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".admin-tab").forEach((item) => item.classList.remove("active"));
      $$(".admin-section").forEach((section) => section.classList.remove("active"));

      tab.classList.add("active");
      const target = $(`#${tab.dataset.tab}`);
      if (target) target.classList.add("active");
    });
  });
}

async function loadAdminData() {
  const contentResult = await api("/api/content");
  adminContent = contentResult.data || {};

  adminContent.profile = adminContent.profile || {};
  adminContent.settings = adminContent.settings || {};
  adminContent.projects = Array.isArray(adminContent.projects) ? adminContent.projects : [];
  adminContent.interests = Array.isArray(adminContent.interests) ? adminContent.interests : [];
  adminContent.socials = Array.isArray(adminContent.socials) ? adminContent.socials : [];

  const dashboard = await api("/api/admin/dashboard");
  $("#statProjects").textContent = dashboard.data.projects;
  $("#statMessages").textContent = dashboard.data.contacts;
  $("#statInterests").textContent = dashboard.data.interests;
  $("#statSocials").textContent = dashboard.data.socials;

  contactsCache = (await api("/api/admin/contacts")).data || [];

  renderProfileEditor();
  renderSettingsEditor();
  renderProjectsEditor();
  renderInterestsEditor();
  renderSocialsEditor();
  renderMessages();

  adminDataLoaded = true;
  const saveBtn = $("#saveContentBtn");
  if (saveBtn) saveBtn.disabled = false;
}

function renderProfileEditor() {
  const p = adminContent.profile || {};
  $("#profileEditor").innerHTML = `
    <div class="row">
      <div class="field">
        <label>نام برند</label>
        <input class="input" id="profileName" value="${escapeHtml(p.name)}">
      </div>
      <div class="field">
        <label>نام کامل</label>
        <input class="input" id="profileFullName" value="${escapeHtml(p.fullName)}">
      </div>
    </div>

    <div class="field">
      <label>عنوان معرفی</label>
      <input class="input" id="profileTitle" value="${escapeHtml(p.title)}">
    </div>

    <div class="field">
      <label>متن معرفی کوتاه</label>
      <textarea class="textarea" id="profileIntro">${escapeHtml(p.intro)}</textarea>
    </div>

    <div class="field">
      <label>درباره من</label>
      <textarea class="textarea" id="profileAbout">${escapeHtml(p.about)}</textarea>
    </div>

    <div class="field">
      <label>لینک تصویر پروفایل، اختیاری</label>
      <input class="input" id="profileAvatar" value="${escapeHtml(p.avatar || "")}" placeholder="https://example.com/avatar.jpg" dir="ltr">
    </div>

    <label class="mini-check">
      <input type="checkbox" id="profileShowAvatar" ${p.showAvatar ? "checked" : ""}>
      نمایش تصویر پروفایل در صفحه اصلی
    </label>
  `;
}

function renderSettingsEditor() {
  const s = adminContent.settings || {};
  $("#settingsEditor").innerHTML = `
    <div class="row row-3">
      <label class="mini-check"><input type="checkbox" id="showProjects" ${s.showProjects ? "checked" : ""}> نمایش پروژه‌ها</label>
      <label class="mini-check"><input type="checkbox" id="showInterests" ${s.showInterests ? "checked" : ""}> نمایش علایق</label>
      <label class="mini-check"><input type="checkbox" id="showSocials" ${s.showSocials ? "checked" : ""}> نمایش شبکه‌ها</label>
    </div>

    <div class="field">
      <label>متن فوتر</label>
      <input class="input" id="footerText" value="${escapeHtml(s.footerText)}">
    </div>
  `;
}

function renderProjectsEditor() {
  const box = $("#projectsEditor");

  if (!adminContent.projects.length) {
    box.innerHTML = `<p class="muted">هنوز پروژه‌ای وجود ندارد. با دکمه «افزودن پروژه» یک مورد بساز.</p>`;
    return;
  }

  box.innerHTML = adminContent.projects
    .map(
      (p, index) => `
      <div class="editor-item" data-project-index="${index}">
        <div class="row">
          <div class="field">
            <label>نام پروژه</label>
            <input class="input p-title" value="${escapeHtml(p.title)}">
          </div>
          <div class="field">
            <label>آیکون کوتاه، وقتی تصویر نداری</label>
            <input class="input p-icon" value="${escapeHtml(p.icon || "◌")}">
          </div>
        </div>

        <div class="field">
          <label>توضیح کوتاه پروژه</label>
          <textarea class="textarea p-description">${escapeHtml(p.description)}</textarea>
        </div>

        <div class="field">
          <label>هدف پروژه</label>
          <textarea class="textarea p-goal">${escapeHtml(p.goal || "")}</textarea>
        </div>

        <div class="field">
          <label>چیزی که در این پروژه تمرین یا یاد گرفته‌ای</label>
          <textarea class="textarea p-learning">${escapeHtml(p.learning || "")}</textarea>
        </div>

        <div class="row">
          <div class="field">
            <label>لینک تصویر یا اسکرین‌شات پروژه، اختیاری</label>
            <input class="input p-image" value="${escapeHtml(p.image || "")}" placeholder="https://example.com/shot.jpg" dir="ltr">
          </div>
          <div class="field">
            <label>آخرین به‌روزرسانی</label>
            <input class="input p-updated" value="${escapeHtml(p.updatedAt || "")}" placeholder="مثلاً ۱۴۰۳">
          </div>
        </div>

        <label class="mini-check">
          <input type="checkbox" class="p-show-image" ${p.showImage ? "checked" : ""}>
          تصویر این پروژه نمایش داده شود
        </label>

        <div class="row">
          <div class="field">
            <label>فناوری‌ها، با کاما جدا کن</label>
            <input class="input p-technologies" value="${escapeHtml((p.technologies || []).join(", "))}">
          </div>
          <div class="field">
            <label>وضعیت</label>
            <input class="input p-status" value="${escapeHtml(p.status)}">
          </div>
        </div>

        <div class="row">
          <div class="field">
            <label>لینک مشاهده</label>
            <input class="input p-link" value="${escapeHtml(p.link || "")}" dir="ltr">
          </div>
          <div class="field">
            <label>لینک GitHub</label>
            <input class="input p-github" value="${escapeHtml(p.github || "")}" dir="ltr">
          </div>
        </div>

        <label class="mini-check">
          <input type="checkbox" class="p-featured" ${p.featured ? "checked" : ""}>
          نمایش در صفحه اصلی
        </label>

        <button class="btn btn-danger remove-project" type="button">حذف پروژه</button>
      </div>
    `
    )
    .join("");

  $$(".remove-project").forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.closest("[data-project-index]").dataset.projectIndex);
      collectAdminContent();
      adminContent.projects.splice(index, 1);
      renderProjectsEditor();
    });
  });
}

function renderInterestsEditor() {
  const box = $("#interestsEditor");

  if (!adminContent.interests.length) {
    box.innerHTML = `<p class="muted">هنوز علاقه‌مندی‌ای وجود ندارد. با دکمه «افزودن علاقه‌مندی» یک مورد بساز.</p>`;
    return;
  }

  box.innerHTML = adminContent.interests
    .map(
      (item, index) => `
      <div class="editor-item" data-interest-index="${index}">
        <div class="field">
          <label>عنوان علاقه‌مندی</label>
          <input class="input i-title" value="${escapeHtml(item.title)}">
        </div>
        <div class="field">
          <label>توضیح</label>
          <textarea class="textarea i-description">${escapeHtml(item.description)}</textarea>
        </div>
        <button class="btn btn-danger remove-interest" type="button">حذف</button>
      </div>
    `
    )
    .join("");

  $$(".remove-interest").forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.closest("[data-interest-index]").dataset.interestIndex);
      collectAdminContent();
      adminContent.interests.splice(index, 1);
      renderInterestsEditor();
    });
  });
}

function renderSocialsEditor() {
  const box = $("#socialsEditor");

  if (!adminContent.socials.length) {
    box.innerHTML = `<p class="muted">هنوز لینکی وجود ندارد. با دکمه «افزودن لینک» یک مورد بساز.</p>`;
    return;
  }

  box.innerHTML = adminContent.socials
    .map(
      (item, index) => `
      <div class="editor-item" data-social-index="${index}">
        <div class="row">
          <div class="field">
            <label>نام شبکه</label>
            <input class="input s-name" value="${escapeHtml(item.name)}">
          </div>
          <div class="field">
            <label>لینک</label>
            <input class="input s-url" value="${escapeHtml(item.url)}" dir="ltr">
          </div>
        </div>
        <label class="mini-check">
          <input type="checkbox" class="s-active" ${item.active ? "checked" : ""}>
          فعال باشد
        </label>
        <button class="btn btn-danger remove-social" type="button">حذف</button>
      </div>
    `
    )
    .join("");

  $$(".remove-social").forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.closest("[data-social-index]").dataset.socialIndex);
      collectAdminContent();
      adminContent.socials.splice(index, 1);
      renderSocialsEditor();
    });
  });
}

function renderMessages() {
  const box = $("#messagesList");

  if (!contactsCache.length) {
    box.innerHTML = `<p class="muted">هنوز پیامی ثبت نشده است.</p>`;
    return;
  }

  box.innerHTML = contactsCache
    .map(
      (m) => `
      <article class="message-item">
        <strong>${escapeHtml(m.subject)}</strong>
        <div class="muted small">${escapeHtml(m.name)} - ${escapeHtml(m.email)}</div>
        <p>${escapeHtml(m.message)}</p>
        <div class="muted small">${new Date(m.createdAt).toLocaleString("fa-IR")}</div>
        <button class="btn btn-danger delete-message" data-id="${escapeHtml(m.id)}" type="button">حذف پیام</button>
      </article>
    `
    )
    .join("");

  $$(".delete-message").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("این پیام حذف شود؟")) return;

      try {
        await api(`/api/admin/contacts/${btn.dataset.id}`, { method: "DELETE" });
        contactsCache = contactsCache.filter((item) => item.id !== btn.dataset.id);
        renderMessages();
        $("#statMessages").textContent = contactsCache.length;
        adminNotify("پیام حذف شد.");
      } catch (error) {
        adminNotify(error.message, "error");
      }
    });
  });
}

function collectAdminContent() {
  if (!adminContent) return;

  if ($("#profileName")) {
    adminContent.profile = {
      name: $("#profileName").value,
      fullName: $("#profileFullName").value,
      title: $("#profileTitle").value,
      intro: $("#profileIntro").value,
      about: $("#profileAbout").value,
      avatar: $("#profileAvatar").value,
      showAvatar: $("#profileShowAvatar").checked
    };
  }

  if ($("#footerText")) {
    adminContent.settings = {
      showProjects: $("#showProjects").checked,
      showInterests: $("#showInterests").checked,
      showSocials: $("#showSocials").checked,
      footerText: $("#footerText").value
    };
  }

  adminContent.projects = $$("[data-project-index]").map((item, index) => ({
    id: adminContent.projects[index]?.id || "",
    title: $(".p-title", item).value,
    icon: $(".p-icon", item).value,
    description: $(".p-description", item).value,
    goal: $(".p-goal", item).value,
    learning: $(".p-learning", item).value,
    image: $(".p-image", item).value,
    showImage: $(".p-show-image", item).checked,
    updatedAt: $(".p-updated", item).value,
    technologies: $(".p-technologies", item).value.split(",").map((x) => x.trim()).filter(Boolean),
    status: $(".p-status", item).value,
    link: $(".p-link", item).value,
    github: $(".p-github", item).value,
    featured: $(".p-featured", item).checked
  }));

  adminContent.interests = $$("[data-interest-index]").map((item, index) => ({
    id: adminContent.interests[index]?.id || "",
    title: $(".i-title", item).value,
    description: $(".i-description", item).value
  }));

  adminContent.socials = $$("[data-social-index]").map((item, index) => ({
    id: adminContent.socials[index]?.id || "",
    name: $(".s-name", item).value,
    url: $(".s-url", item).value,
    active: $(".s-active", item).checked
  }));
}

function setupAdminActions() {
  const saveBtn = $("#saveContentBtn");
  if (saveBtn) {
    saveBtn.disabled = true;

    saveBtn.addEventListener("click", async () => {
      if (!adminDataLoaded) {
        adminNotify("هنوز اطلاعات بارگذاری نشده است. کمی صبر کن.", "error");
        return;
      }

      collectAdminContent();
      saveBtn.disabled = true;

      try {
        const result = await api("/api/admin/content", {
          method: "PUT",
          body: JSON.stringify(adminContent)
        });

        adminContent = result.data;
        adminNotify("همه تغییرات ذخیره شد.");
        await loadAdminData();
      } catch (error) {
        adminNotify(error.message, "error");
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  const addProjectBtn = $("#addProjectBtn");
  if (addProjectBtn) {
    addProjectBtn.addEventListener("click", () => {
      if (!adminDataLoaded) return;
      collectAdminContent();
      adminContent.projects.push({
        id: "",
        title: "پروژه جدید",
        description: "توضیح کوتاه پروژه",
        goal: "هدف این پروژه را اینجا بنویس.",
        learning: "در این پروژه چه چیزی تمرین یا یاد گرفته‌ای؟",
        icon: "◌",
        image: "",
        showImage: false,
        technologies: [],
        status: "در حال توسعه",
        updatedAt: "۱۴۰۳",
        link: "",
        github: "",
        featured: false
      });
      renderProjectsEditor();
    });
  }

  const addInterestBtn = $("#addInterestBtn");
  if (addInterestBtn) {
    addInterestBtn.addEventListener("click", () => {
      if (!adminDataLoaded) return;
      collectAdminContent();
      adminContent.interests.push({
        id: "",
        title: "علاقه‌مندی جدید",
        description: "توضیح کوتاه"
      });
      renderInterestsEditor();
    });
  }

  const addSocialBtn = $("#addSocialBtn");
  if (addSocialBtn) {
    addSocialBtn.addEventListener("click", () => {
      if (!adminDataLoaded) return;
      collectAdminContent();
      adminContent.socials.push({
        id: "",
        name: "شبکه جدید",
        url: "https://example.com",
        active: true
      });
      renderSocialsEditor();
    });
  }

  const logoutBtn = $("#logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      try {
        await api("/api/admin/logout", { method: "POST", body: "{}" });
      } catch {}
      location.reload();
    });
  }
}

/* ---------- Boot ---------- */

document.addEventListener("DOMContentLoaded", async () => {
  setupNav();
  setupContactForm();

  if (document.body.classList.contains("admin-body")) {
    await initAdmin();
  } else {
    try {
      await loadPublicContent();
    } catch (error) {
      console.error("خطا در بارگذاری محتوا:", error);
    }
  }
});
