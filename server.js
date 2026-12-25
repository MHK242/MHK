const path = require("path");
const fs = require("fs/promises");
const express = require("express");
const session = require("express-session");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const compression = require("compression");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const app = express();

const PORT = process.env.PORT || 3000;
const CONTENT_FILE = path.join(__dirname, "content.json");
const CONTACTS_FILE = path.join(__dirname, "contacts.json");

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "ChangeMe12345";
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-secret-change-me";

app.use(
  helmet({
    contentSecurityPolicy: false
  })
);

app.use(compression());

app.use(
  express.json({
    limit: "120kb"
  })
);

app.use(
  express.urlencoded({
    extended: false,
    limit: "120kb"
  })
);

app.use(
  session({
    name: "mhk.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 3
    }
  })
);

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 250,
  standardHeaders: true,
  legacyHeaders: false
});

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  message: {
    success: false,
    message: "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید."
  }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: {
    success: false,
    message: "تلاش بیش از حد برای ورود. کمی بعد دوباره تلاش کنید."
  }
});

app.use(publicLimiter);

app.use(
  express.static(__dirname, {
    extensions: ["html"],
    index: "index.html"
  })
);

function isString(value, min = 0, max = 1000) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

function cleanText(value) {
  return String(value || "").trim();
}

function safeUrl(value) {
  const url = cleanText(value);
  if (!url) return "";
  if (url.startsWith("mailto:")) return url;
  try {
    const parsed = new URL(url);
    if (["http:", "https:"].includes(parsed.protocol)) return url;
  } catch {}
  return "";
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    await writeJson(filePath, fallback);
    return fallback;
  }
}

async function writeJson(filePath, data) {
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

async function getContent() {
  return readJson(CONTENT_FILE, {});
}

async function saveContent(content) {
  await writeJson(CONTENT_FILE, content);
}

async function getContacts() {
  return readJson(CONTACTS_FILE, []);
}

async function saveContacts(contacts) {
  await writeJson(CONTACTS_FILE, contacts);
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin === true) {
    return next();
  }

  return res.status(401).json({
    success: false,
    message: "برای دسترسی باید وارد پنل مدیریت شوید."
  });
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function sanitizeProject(project) {
  return {
    id: project.id || makeId("p"),
    title: cleanText(project.title).slice(0, 90),
    description: cleanText(project.description).slice(0, 700),
    goal: cleanText(project.goal || "").slice(0, 700),
    learning: cleanText(project.learning || "").slice(0, 700),
    icon: cleanText(project.icon || "◌").slice(0, 4),
    image: safeUrl(project.image),
    showImage: Boolean(project.showImage),
    technologies: Array.isArray(project.technologies)
      ? project.technologies.map((x) => cleanText(x).slice(0, 40)).filter(Boolean).slice(0, 12)
      : [],
    status: cleanText(project.status || "در حال توسعه").slice(0, 60),
    updatedAt: cleanText(project.updatedAt || "").slice(0, 40),
    link: safeUrl(project.link),
    github: safeUrl(project.github),
    featured: Boolean(project.featured)
  };
}

function sanitizeInterest(interest) {
  return {
    id: interest.id || makeId("i"),
    title: cleanText(interest.title).slice(0, 80),
    description: cleanText(interest.description).slice(0, 500)
  };
}

function sanitizeSocial(social) {
  return {
    id: social.id || makeId("s"),
    name: cleanText(social.name).slice(0, 50),
    url: safeUrl(social.url),
    active: Boolean(social.active)
  };
}

app.get("/api/content", async (req, res) => {
  const content = await getContent();
  res.json({
    success: true,
    data: content
  });
});

app.post("/api/contact", contactLimiter, async (req, res) => {
  const name = cleanText(req.body.name);
  const email = cleanText(req.body.email);
  const subject = cleanText(req.body.subject);
  const message = cleanText(req.body.message);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (!isString(name, 2, 80)) {
    return res.status(400).json({
      success: false,
      message: "نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد."
    });
  }

  if (!emailOk || email.length > 120) {
    return res.status(400).json({
      success: false,
      message: "ایمیل معتبر نیست."
    });
  }

  if (!isString(subject, 2, 120)) {
    return res.status(400).json({
      success: false,
      message: "موضوع پیام را درست وارد کنید."
    });
  }

  if (!isString(message, 8, 1500)) {
    return res.status(400).json({
      success: false,
      message: "متن پیام باید حداقل ۸ کاراکتر باشد."
    });
  }

  const contacts = await getContacts();

  contacts.unshift({
    id: makeId("m"),
    name,
    email,
    subject,
    message,
    createdAt: new Date().toISOString()
  });

  await saveContacts(contacts);

  res.json({
    success: true,
    message: "پیام شما با موفقیت ثبت شد."
  });
});

app.post("/api/admin/login", authLimiter, async (req, res) => {
  const username = cleanText(req.body.username);
  const password = String(req.body.password || "");

  const usernameOk = username === ADMIN_USERNAME;
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const passwordOk = await bcrypt.compare(password, passwordHash);

  if (!usernameOk || !passwordOk) {
    return res.status(401).json({
      success: false,
      message: "نام کاربری یا رمز عبور اشتباه است."
    });
  }

  req.session.admin = true;

  res.json({
    success: true,
    message: "ورود موفق بود."
  });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("mhk.sid");
    res.json({
      success: true
    });
  });
});

app.get("/api/admin/me", (req, res) => {
  res.json({
    success: true,
    loggedIn: Boolean(req.session && req.session.admin === true)
  });
});

app.get("/api/admin/dashboard", requireAdmin, async (req, res) => {
  const content = await getContent();
  const contacts = await getContacts();

  res.json({
    success: true,
    data: {
      projects: content.projects?.length || 0,
      interests: content.interests?.length || 0,
      socials: content.socials?.length || 0,
      contacts: contacts.length,
      latestMessages: contacts.slice(0, 5)
    }
  });
});

app.put("/api/admin/content", requireAdmin, async (req, res) => {
  const body = req.body || {};

  const updated = {
    profile: {
        name: cleanText(body.profile?.name || "MHK").slice(0, 50),
        fullName: cleanText(body.profile?.fullName || "محمدحسین کاظمی").slice(0, 80),
        title: cleanText(body.profile?.title || "").slice(0, 140),
        intro: cleanText(body.profile?.intro || "").slice(0, 900),
        about: cleanText(body.profile?.about || "").slice(0, 1200),
        avatar: safeUrl(body.profile?.avatar),
        showAvatar: Boolean(body.profile?.showAvatar)
        },
    settings: {
      showProjects: Boolean(body.settings?.showProjects),
      showInterests: Boolean(body.settings?.showInterests),
      showSocials: Boolean(body.settings?.showSocials),
      footerText: cleanText(body.settings?.footerText || "").slice(0, 250)
    },
    projects: Array.isArray(body.projects) ? body.projects.map(sanitizeProject).filter((x) => x.title).slice(0, 50) : [],
    interests: Array.isArray(body.interests) ? body.interests.map(sanitizeInterest).filter((x) => x.title).slice(0, 50) : [],
    socials: Array.isArray(body.socials) ? body.socials.map(sanitizeSocial).filter((x) => x.name && x.url).slice(0, 30) : []
  };

  await saveContent(updated);

  res.json({
    success: true,
    message: "محتوا ذخیره شد.",
    data: updated
  });
});

app.get("/api/admin/contacts", requireAdmin, async (req, res) => {
  const contacts = await getContacts();
  res.json({
    success: true,
    data: contacts
  });
});

app.delete("/api/admin/contacts/:id", requireAdmin, async (req, res) => {
  const contacts = await getContacts();
  const filtered = contacts.filter((item) => item.id !== req.params.id);

  await saveContacts(filtered);

  res.json({
    success: true,
    message: "پیام حذف شد."
  });
});

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({
      success: false,
      message: "مسیر API پیدا نشد."
    });
  }

  res.status(404).sendFile(path.join(__dirname, "index.html"));
});

app.use((err, req, res, next) => {
  console.error(err);

  res.status(500).json({
    success: false,
    message: "خطای داخلی سرور رخ داد."
  });
});

app.listen(PORT, () => {
  console.log(`MHK website is running on http://localhost:${PORT}`);
});