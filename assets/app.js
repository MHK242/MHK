"use strict";

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));

const SOCIAL_PLATFORMS = [
  { name: "Instagram", icon: "instagram.svg" },
  { name: "LinkedIn", icon: "linkedin.svg" },
  { name: "GitHub", icon: "github.svg" }
];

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

  $$(".reveal").forEach((element) => observer.observe(element));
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

function safeWebUrl(value) {
  const url = String(value || "").trim();
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? url : "";
  } catch {
    return "";
  }
}

function projectCard(project) {
  const technologies = (project.technologies || [])
    .map((technology) => `<span class="tag">${escapeHtml(technology)}</span>`)
    .join("");
  const projectUrl = safeWebUrl(project.link);
  const githubUrl = safeWebUrl(project.github);
  const imageUrl = safeWebUrl(project.image);
  const links = [
    projectUrl ? `<a class="card-link" href="${escapeHtml(projectUrl)}" target="_blank" rel="noopener">مشاهده پروژه</a>` : "",
    githubUrl ? `<a class="card-link" href="${escapeHtml(githubUrl)}" target="_blank" rel="noopener">مخزن GitHub</a>` : ""
  ].filter(Boolean).join("");
  const hasImage = project.showImage && imageUrl;

  return `
    <article class="card project-card reveal">
      ${
        hasImage
          ? `<div class="project-image-wrap">
              <img class="project-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(project.title)}" loading="lazy">
            </div>`
          : `<div class="project-placeholder">
              <div class="project-icon">${escapeHtml(project.icon || "◌")}</div>
              <span>تصویر پروژه بعداً قابل افزودن است</span>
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
        ${technologies ? `<div class="tags">${technologies}</div>` : ""}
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
  return SOCIAL_PLATFORMS
    .map((platform) => (socials || []).find((item) => item.name === platform.name))
    .map((item, index) => {
      const platform = SOCIAL_PLATFORMS[index];
      const icon = `<img class="social-icon" src="./assets/icons/${platform.icon}" alt="" width="20" height="20">`;
      const url = item?.active ? safeWebUrl(item.url) : "";
      return url
        ? `<a class="social-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">${icon}${platform.name}</a>`
        : `<span class="social-link" aria-disabled="true" title="این لینک هنوز ثبت نشده است.">${icon}${platform.name}</span>`;
    })
    .join("");
}

function renderAvatar(profile) {
  $$("[data-profile-avatar-box]").forEach((box) => {
    const avatar = safeWebUrl(profile.avatar);
    if (profile.showAvatar && avatar) {
      box.innerHTML = `<img class="profile-avatar" src="${escapeHtml(avatar)}" alt="${escapeHtml(profile.fullName || profile.name)}" loading="lazy">`;
    } else {
      box.innerHTML = `<div class="profile-avatar-placeholder">MHK</div>`;
    }
  });
}

async function loadPublicContent() {
  const response = await fetch("./content.json");
  if (!response.ok) throw new Error("خطا در دریافت اطلاعات سایت");
  const siteContent = await response.json();
  const profile = siteContent.profile || {};
  const settings = siteContent.settings || {};

  setText("[data-profile-name]", profile.name);
  setText("[data-profile-fullname]", profile.fullName);
  setText("[data-profile-title]", profile.title);
  setText("[data-profile-intro]", profile.intro);
  setText("[data-profile-about]", profile.about);
  setText("[data-footer-text]", settings.footerText);

  renderAvatar(profile);

  const projects = siteContent.projects || [];
  const featuredProjects = projects.filter((project) => project.featured);
  const interests = siteContent.interests || [];
  const socials = siteContent.socials || [];

  const featuredBox = $("#featuredProjects");
  if (featuredBox) {
    featuredBox.innerHTML = (featuredProjects.length ? featuredProjects : projects).map(projectCard).join("")
      || `<p class="muted">هنوز پروژه‌ای ثبت نشده است.</p>`;
  }

  const projectsBox = $("#projectsList");
  if (projectsBox) {
    projectsBox.innerHTML = projects.map(projectCard).join("")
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

  if (settings.showProjects === false) $$(".projects-section").forEach((element) => element.classList.add("hidden"));
  if (settings.showInterests === false) $$(".interests-section").forEach((element) => element.classList.add("hidden"));
  if (settings.showSocials === false) $$(".socials-section").forEach((element) => element.classList.add("hidden"));

  setupMotion();
}

document.addEventListener("DOMContentLoaded", async () => {
  setupNav();
  try {
    await loadPublicContent();
  } catch (error) {
    console.error("خطا در بارگذاری محتوا:", error);
  }
});
