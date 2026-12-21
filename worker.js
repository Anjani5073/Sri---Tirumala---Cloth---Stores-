
const encoder = new TextEncoder();

async function sign(value, password) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(value)
  );

  return btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function isLoggedIn(request, env) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(/STCS_SESSION=([^;]+)/);

  if (!match) return false;

  const parts = match[1].split(".");
  if (parts.length !== 2) return false;

  const [expiry, signature] = parts;
  if (!/^\d+$/.test(expiry)) return false;
  if (Number(expiry) < Date.now()) return false;

  const expected = await sign(expiry, env.ADMIN_PASSWORD);
  return signature === expected;
}

function loginPage() {
  return new Response(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>STCS Admin Login</title>
  <style>
    body {
      font-family: Arial, sans-serif;
      background: #f7f1e8;
      display: grid;
      place-items: center;
      min-height: 100vh;
      margin: 0;
    }
    .login {
      background: white;
      padding: 30px;
      border-radius: 12px;
      width: min(320px, 80%);
      box-shadow: 0 4px 18px #0002;
    }
    h2 { color: #70252d; text-align: center; }
    input, button {
      box-sizing: border-box;
      width: 100%;
      padding: 12px;
      margin: 9px 0;
      border-radius: 6px;
      border: 1px solid #ccc;
    }
    button {
      background: #70252d;
      color: white;
      cursor: pointer;
      border: 0;
    }
    #message { color: #b00020; text-align: center; }
  </style>
</head>
<body>
  <div class="login">
    <h2>STCS Admin</h2>
    <form id="loginForm">
      <input name="username" placeholder="Username" required>
      <input name="password" type="password" placeholder="Password" required>
      <button type="submit">Login</button>
    </form>
    <p id="message"></p>
  </div>
  <script>
    document.getElementById("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.get("username"),
          password: form.get("password")
        })
      });
      const result = await response.json();
      if (result.success) {
        location.href = "/admin";
      } else {
        document.getElementById("message").textContent = "Incorrect username or password.";
      }
    });
  </script>
</body>
</html>`, {
    headers: { "Content-Type": "text/html; charset=UTF-8" }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/test-db") {
      try {
        const result = await env.DB
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all();

        return Response.json({ success: true, tables: result.results });
      } catch (error) {
        return Response.json({ success: false, error: error.message }, { status: 500 });
      }
    }

    if (url.pathname === "/api/admin/login" && request.method === "POST") {
      try {
        const data = await request.json();

        if (
          data.username !== env.ADMIN_USERNAME ||
          data.password !== env.ADMIN_PASSWORD
        ) {
          return Response.json({ success: false }, { status: 401 });
        }

        const expiry = String(Date.now() + 8 * 60 * 60 * 1000);
        const signature = await sign(expiry, env.ADMIN_PASSWORD);

        return Response.json(
          { success: true },
          {
            headers: {
              "Set-Cookie": `STCS_SESSION=${expiry}.${signature}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`
            }
          }
        );
      } catch {
        return Response.json({ success: false }, { status: 400 });
      }
    }

    if (url.pathname === "/api/admin/logout" && request.method === "POST") {
      return new Response(null, {
        status: 204,
        headers: {
          "Set-Cookie": "STCS_SESSION=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0"
        }
      });
    }

    if (url.pathname === "/admin" || url.pathname === "/admin/") {
      if (await isLoggedIn(request, env)) {
        return new Response(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>STCS Admin</title>
</head>
<body style="font-family:Arial;text-align:center;padding:50px;background:#f7f1e8">
  <h1 style="color:#70252d">Welcome to STCS Admin</h1>
  <p>Your private admin login is working successfully.</p>
  <p>Next, we will add product management.</p>
  <button onclick="fetch('/api/admin/logout',{method:'POST'}).then(()=>location.href='/admin')">
    Logout
  </button>
</body>
</html>`, {
          headers: { "Content-Type": "text/html; charset=UTF-8" }
        });
      }

      return loginPage();
    }

    return env.ASSETS.fetch(request);
  }
};
