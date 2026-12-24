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
  if (!/^\d+$/.test(expiry) || Number(expiry) < Date.now()) {
    return false;
  }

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
body{font-family:Arial;background:#f7f1e8;display:grid;place-items:center;min-height:100vh;margin:0}
.login{background:white;padding:30px;border-radius:12px;width:min(320px,80%);box-shadow:0 4px 18px #0002}
h2{color:#70252d;text-align:center}
input,button{box-sizing:border-box;width:100%;padding:12px;margin:9px 0;border-radius:6px;border:1px solid #ccc}
button{background:#70252d;color:white;cursor:pointer;border:0}
#message{color:#b00020;text-align:center}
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
document.getElementById("loginForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const form=new FormData(e.target);
 const response=await fetch("/api/admin/login",{
  method:"POST",
  headers:{"Content-Type":"application/json"},
  body:JSON.stringify({
   username:form.get("username"),
   password:form.get("password")
  })
 });
 const result=await response.json();
 if(result.success) location.href="/admin";
 else document.getElementById("message").textContent="Incorrect username or password.";
});
</script>
</body>
</html>`, {
    headers: { "Content-Type": "text/html; charset=UTF-8" }
  });
}

function dashboardPage() {
  return new Response(`<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>STCS Product Dashboard</title>
<style>
*{box-sizing:border-box}
body{font-family:Arial,sans-serif;background:#f7f1e8;margin:0;color:#333}
header{background:#70252d;color:white;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;gap:12px}
header h2{margin:0;font-size:21px}
button{border:0;border-radius:6px;padding:11px 16px;cursor:pointer;background:#70252d;color:white}
.logout{background:white;color:#70252d}
main{max-width:1050px;margin:25px auto;padding:0 15px}
.panel{background:white;padding:22px;border-radius:10px;margin-bottom:22px;box-shadow:0 2px 10px #0001}
h3{color:#70252d;margin-top:0}
form{display:grid;grid-template-columns:1fr 1fr;gap:13px}
input,select,textarea{width:100%;padding:12px;border:1px solid #ccc;border-radius:6px;font:inherit}
textarea{grid-column:1/-1;min-height:75px}
.actions{grid-column:1/-1;display:flex;gap:10px;flex-wrap:wrap}
.secondary{background:#777}
#message{margin-top:12px;color:#276738}
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;min-width:650px}
th,td{padding:11px;border-bottom:1px solid #ddd;text-align:left}
th{background:#f3e9df;color:#70252d}
.small{padding:7px 10px;margin:2px}
.delete{background:#a52b2b}
@media(max-width:600px){form{grid-template-columns:1fr}textarea,.actions{grid-column:1}header h2{font-size:17px}}
</style>
</head>
<body>
<header>
<h2>STCS Admin Dashboard</h2>
<button class="logout" id="logout">Logout</button>
</header>
<main>
<section class="panel">
<h3 id="formTitle">Add New Product</h3>
<form id="productForm">
<input id="name" placeholder="Product name" required>
<select id="category" required>
<option value="">Select main category</option>
<option>Men's Wear</option>
<option>Women's Wear</option>
<option>Home & Essentials</option>
<option>Other Products</option>
</select>
<input id="type" placeholder="Product type (e.g. Sarees, Shirting)" required>
<input id="price" type="number" min="0" step="0.01" placeholder="Price in ₹" required>
<input id="stockQuantity" type="number" min="0" step="1" placeholder="General stock quantity (optional)">
<label style="grid-column:1/-1">
  Product Photo
  <input id="productImage" type="file" accept="image/*">
</label>
<div style="grid-column:1/-1;border:1px solid #ead8c0;padding:15px;border-radius:8px">
  <h3>Product Colours & Sizes</h3>
  <div id="variantsContainer"></div>
  <button type="button" id="addVariant">+ Add Another Colour</button>
</div>
<textarea id="description" placeholder="Product description (optional)"></textarea>
<div class="actions">
<button type="submit" id="saveButton">Add Product</button>
<button type="button" class="secondary" id="cancelEdit" hidden>Cancel Edit</button>
</div>
</form>
<p id="message"></p>
</section>
<section class="panel">
<h3>Products</h3>
<div class="table-wrap">
<table>
<thead>
<tr><th>ID</th><th>Product</th><th>Category</th><th>Type</th><th>Price</th><th>Actions</th></tr>
</thead>
<tbody id="products">
<tr><td colspan="6">Loading products...</td></tr>
</tbody>
</table>
</div>
</section>
</main>
<script>
let editingId=null;
const el=id=>document.getElementById(id);
const message=el("message");
function addVariantRow() {
  const container = el("variantsContainer");

  const row = document.createElement("div");
  row.style.cssText = "border:1px solid #ddd;padding:12px;margin:12px 0;border-radius:8px";

 row.innerHTML =
    '<label>Colour Name</label>' +
    '<input class="variant-color" placeholder="Example: Blue" required>' +
    '<label>Colour Photo</label>' +
    '<input class="variant-image" type="file" accept="image/*">' +
    '<label>Options and Stock Quantities</label>' +
    '<input class="variant-sizes" placeholder="Example: 4x4:5, Big:10, 2.50 m:8">' +
    '<button type="button" class="secondary remove-variant">Remove Colour</button>';

  row.querySelector(".remove-variant").addEventListener("click", () => {
    row.remove();
  });

  container.appendChild(row);
}

el("addVariant").addEventListener("click", addVariantRow);

async function api(path,options={}){
 const response=await fetch(path,options);
 if(response.status===401){location.href="/admin";throw new Error("Please log in again.");}
 const data=await response.json();
 if(!response.ok) throw new Error(data.error||"Something went wrong.");
 return data;
}
async function uploadProductImage(file) {
  const image = new Image();
  const reader = new FileReader();

  const dataUrl = await new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  image.src = dataUrl;

  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
  });

  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");

  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);

  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);

  const compressedImage = canvas.toDataURL("image/jpeg", 0.75);

  const result = await api("/api/images", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: compressedImage })
  });

  return result.image_url;
}

function resetForm() {
  editingId = null;
  el("productForm").reset();
  el("variantsContainer").replaceChildren();
  el("formTitle").textContent = "Add New Product";
  el("saveButton").textContent = "Add Product";
  el("cancelEdit").hidden = true;
}

async function loadProducts() {
  try {
    const data = await api("/api/products");
    const tbody = el("products");
    tbody.replaceChildren();

    if (!data.products.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 6;
      cell.textContent = "No products added yet.";
      row.appendChild(cell);
      tbody.appendChild(row);
      return;
    }

    data.products.forEach(product => {
      const row = document.createElement("tr");

      [
        product.id,
        product.name,
        product.category,
        product.product_type,
        "₹" + Number(product.price).toFixed(2)
      ].forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value ?? "";
        row.appendChild(cell);
      });

      const actions = document.createElement("td");
      const edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.className = "small";

      edit.addEventListener("click", () => {
        editingId = product.id;

        el("name").value = product.name;
        el("category").value = product.category;
        el("type").value = product.product_type;
        el("price").value = product.price;
        el("stockQuantity").value = product.stock_quantity ?? 0;
        el("stockQuantity").value = product.stock_quantity ?? 0;
        el("description").value = product.description || "";

        const container = el("variantsContainer");
        container.replaceChildren();

        (product.colors || []).forEach(color => {
          addVariantRow();

          const variantRow = container.lastElementChild;

          variantRow.querySelector(".variant-color").value = color.color_name;

          const sizes = (color.sizes || []).map(size =>
            size.size_name + ":" + size.quantity
          ).join(", ");

          variantRow.querySelector(".variant-sizes").value = sizes;

          variantRow.dataset.existingImage = color.image_url || "";
        });

        el("formTitle").textContent = "Edit Product";
        el("saveButton").textContent = "Update Product";
        el("cancelEdit").hidden = false;

        window.scrollTo({ top: 0, behavior: "smooth" });
      });

      const del = document.createElement("button");
      del.textContent = "Delete";
      del.className = "small delete";

      del.addEventListener("click", async () => {
        if (!confirm("Are you sure you want to delete this product?")) return;

        try {
          await api("/api/products/" + product.id, { method: "DELETE" });
          message.textContent = "Product deleted successfully.";
          await loadProducts();
        } catch (error) {
          message.textContent = error.message;
        }
      });

      actions.append(edit, del);
      row.appendChild(actions);
      tbody.appendChild(row);
    });

  } catch (error) {
    message.textContent = error.message;
  }
}
el("productForm").addEventListener("submit", async event => {
  event.preventDefault();
  message.textContent = "Saving product...";

  try {
    const colors = [];

    const variantRows = document.querySelectorAll("#variantsContainer > div");

    for (const row of variantRows) {
      const colorName = row.querySelector(".variant-color").value.trim();
      const imageFile = row.querySelector(".variant-image").files[0];
      const sizesText = row.querySelector(".variant-sizes").value.trim();

      if (!colorName) {
        throw new Error("Please enter a colour name.");
      }

     let imageUrl = row.dataset.existingImage || null;

if (imageFile) {
  imageUrl = await uploadProductImage(imageFile);
}
      const sizes = [];

      if (sizesText) {
        const entries = sizesText.split(",");

        for (const entry of entries) {
          const parts = entry.split(":");

          if (parts.length !== 2 || !parts[0].trim() || !/^\d+$/.test(parts[1].trim())) {
            throw new Error("Enter sizes like S:5, M:10, L:8.");
          }

          sizes.push({
            size_name: parts[0].trim(),
            quantity: Number(parts[1].trim())
          });
        }
      }

      colors.push({
        color_name: colorName,
        image_url: imageUrl,
        sizes: sizes
      });
    }

    const product = {
      name: el("name").value.trim(),
      category: el("category").value,
      product_type: el("type").value.trim(),
      price: Number(el("price").value),
      stock_quantity: Number(el("stockQuantity").value || 0),
      description: el("description").value.trim(),
      image_url: el("productImage").files[0]
  ? await uploadProductImage(el("productImage").files[0])
  : (editingId ? undefined : null),
      colors: colors
    };

    await api(editingId ? "/api/products/" + editingId : "/api/products", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(product)
    });

    message.textContent = editingId
      ? "Product updated successfully."
      : "Product added successfully.";

    resetForm();
    await loadProducts();

  } catch (error) {
    message.textContent = error.message;
  }
});

el("cancelEdit").addEventListener("click",resetForm);

el("logout").addEventListener("click",async()=>{
 await fetch("/api/admin/logout",{method:"POST"});
 location.href="/admin";
});

loadProducts();
</script>
</body>
</html>`, {
    headers: { "Content-Type": "text/html; charset=UTF-8" }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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

    if (url.pathname === "/api/images" && request.method === "POST") {
      if (!(await isLoggedIn(request, env))) {
        return Response.json({ error: "Please log in." }, { status: 401 });
      }

      try {
        const data = await request.json();
        const match = data.image?.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);

        if (!match) {
          return Response.json({ error: "Please upload a valid image." }, { status: 400 });
        }

        const contentType = match[1];
        const base64 = match[2];

        if (base64.length > 2800000) {
          return Response.json({ error: "Image is too large. Please use a smaller image." }, { status: 400 });
        }

        const key = crypto.randomUUID();
        await env.PRODUCT_IMAGES.put(key, base64, {
          metadata: { contentType }
        });

        return Response.json({ success: true, image_url: "/api/images/" + key });
      } catch {
        return Response.json({ error: "Image upload failed." }, { status: 500 });
      }
    }

    const imageMatch = url.pathname.match(/^\/api\/images\/([a-f0-9-]+)$/i);

    if (imageMatch && request.method === "GET") {
     const image = await env.PRODUCT_IMAGES.getWithMetadata(imageMatch[1], "text");

if (!image || !image.value) {
  return new Response("Image not found.", { status: 404 });
}

const bytes = Uint8Array.from(atob(image.value), c => c.charCodeAt(0));

return new Response(bytes, {
  headers: {
    "Content-Type": image.metadata?.contentType || "image/jpeg",
    "Cache-Control": "public, max-age=86400"
  }
});
    }

   
if (url.pathname.startsWith("/api/products")) {
  try {
    // GET: Products with colours, photos, sizes and quantities
    if (url.pathname === "/api/products" && request.method === "GET") {
      const isAdmin = await isLoggedIn(request, env);
      const result = await env.DB.prepare(
        "SELECT id, name, category, product_type, price, description, image_url, stock_quantity, created_at FROM products ORDER BY id DESC"
      ).all();

      const products = await Promise.all(result.results.map(async product => {
        const isAdmin = await isLoggedIn(request, env);
        const colorResult = await env.DB.prepare(
          "SELECT id, color_name, image_url FROM product_colors WHERE product_id=?"
        ).bind(product.id).all();

        const colors = await Promise.all(colorResult.results.map(async color => {
          const sizeResult = await env.DB.prepare(
            "SELECT id, size_name, quantity FROM product_sizes WHERE color_id=?"
          ).bind(color.id).all();

          return {
  ...color,
  sizes: isAdmin
    ? sizeResult.results
    : sizeResult.results.map(size => ({
        id: size.id,
        size_name: size.size_name
      }))
};
        }));

        if (isAdmin) {
  return { ...product, colors };
}

const { stock_quantity, ...publicProduct } = product;
return { ...publicProduct, colors };
      }));

      return Response.json({ products });
    }

    if (!(await isLoggedIn(request, env))) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Save colour and size information
    async function saveVariants(productId, variants) {
      for (const color of variants) {
        if (!color.color_name?.trim()) {
          throw new Error("Every colour needs a name.");
        }

        const result = await env.DB.prepare(
          "INSERT INTO product_colors (product_id, color_name, image_url) VALUES (?, ?, ?)"
        ).bind(
          productId,
          color.color_name.trim(),
          color.image_url || null
        ).run();

        const colorId = result.meta.last_row_id;

        for (const size of (color.sizes || [])) {
          if (!size.size_name?.trim() || !Number.isInteger(size.quantity) || size.quantity < 0) {
            throw new Error("Enter valid sizes and quantities.");
          }

          await env.DB.prepare(
            "INSERT INTO product_sizes (color_id, size_name, quantity) VALUES (?, ?, ?)"
          ).bind(
            colorId,
            size.size_name.trim(),
            size.quantity
          ).run();
        }
      }
    }

    // POST: Add product
    if (url.pathname === "/api/products" && request.method === "POST") {
      const data = await request.json();

      if (!data.name?.trim() || !data.category?.trim() ||
          !data.product_type?.trim() || !Number.isFinite(data.price) ||
          data.price < 0) {
        return Response.json({ error: "Enter valid product details." }, { status: 400 });
      }

      const result = await env.DB.prepare(
       "INSERT INTO products (name, category, product_type, price, description, image_url, stock_quantity) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        data.name.trim(),
        data.category.trim(),
        data.product_type.trim(),
        data.price,
        data.description || "",
        data.image_url || null,
        Number.isInteger(data.stock_quantity) && data.stock_quantity >= 0
  ? data.stock_quantity
  : 0
      ).run();

      if (Array.isArray(data.colors)) {
        await saveVariants(result.meta.last_row_id, data.colors);
      }

      return Response.json({ success: true, id: result.meta.last_row_id });
    }

    // Edit or delete one product
    const match = url.pathname.match(/^\/api\/products\/(\d+)$/);

    if (match) {
      const id = Number(match[1]);

      if (request.method === "PUT") {
        const data = await request.json();

        if (!data.name?.trim() || !data.category?.trim() ||
            !data.product_type?.trim() || !Number.isFinite(data.price) ||
            data.price < 0) {
          return Response.json({ error: "Enter valid product details." }, { status: 400 });
        }

        await env.DB.prepare(
        "UPDATE products SET name=?, category=?, product_type=?, price=?, description=?, image_url=COALESCE(?, image_url), stock_quantity=? WHERE id=?"
        ).bind(
          data.name.trim(),
          data.category.trim(),
          data.product_type.trim(),
          data.price,
         data.description || "",
data.image_url || null,
Number.isInteger(data.stock_quantity) && data.stock_quantity >= 0
  ? data.stock_quantity
  : 0,
id
        ).run();

        if (Array.isArray(data.colors)) {
          await env.DB.prepare(
            "DELETE FROM product_sizes WHERE color_id IN (SELECT id FROM product_colors WHERE product_id=?)"
          ).bind(id).run();

          await env.DB.prepare(
            "DELETE FROM product_colors WHERE product_id=?"
          ).bind(id).run();

          await saveVariants(id, data.colors);
        }

        return Response.json({ success: true });
      }

      if (request.method === "DELETE") {
        await env.DB.prepare(
          "DELETE FROM product_sizes WHERE color_id IN (SELECT id FROM product_colors WHERE product_id=?)"
        ).bind(id).run();

        await env.DB.prepare(
          "DELETE FROM product_colors WHERE product_id=?"
        ).bind(id).run();

        await env.DB.prepare(
          "DELETE FROM products WHERE id=?"
        ).bind(id).run();

        return Response.json({ success: true });
      }
    }

    return Response.json({ error: "Not found" }, { status: 404 });

  } catch (error) {
    return Response.json(
      { error: error.message || "Database operation failed." },
      { status: 500 }
    );
  }
}

    if (url.pathname === "/admin" || url.pathname === "/admin/") {
      if (await isLoggedIn(request, env)) {
        return dashboardPage();
      }
      return loginPage();
    }

    return env.ASSETS.fetch(request);
  }
};
