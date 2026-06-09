const STORAGE_KEY = "vape-stock-mallorca-v1";
const CATALOG_VERSION = 2;
const HISTORY_RESET_VERSION = 1;

function createCatalogProducts() {
  const flavors = [
    "Strawberry Watermelon & Lemon Lime & Blueberry Coconut",
    "Blueberry Ice & Fizzy Cherry & Raspberry Lemon",
    "Watermelon Ice & Strawberry Vanilla Coke & Mixed Berry",
    "Strawberry Dragon Fruit & Red Bull & Raspberry Watermelon",
    "Strawberry Raspberry & Mango Peach & Blueberry Watermelon",
    "Strawberry Kiwi & Blueberry Ice & Watermelon Ice"
  ];
  const labels = [1, 2, 3, 4, 5, 9];

  return flavors.map((flavor, index) => ({
    id: crypto.randomUUID(),
    name: `Vaper sabor ${labels[index]}`,
    flavor,
    category: "Desechable",
    supplier: "",
    cost: 0,
    price: 0,
    stock: 0,
    minStock: 5,
    notes: "Producto cargado desde catalogo inicial.",
    createdAt: new Date().toISOString()
  }));
}

const initialState = {
  catalogVersion: CATALOG_VERSION,
  products: createCatalogProducts(),
  locations: [
    { id: crypto.randomUUID(), name: "Palma" },
    { id: crypto.randomUUID(), name: "Inca" },
    { id: crypto.randomUUID(), name: "Manacor" },
    { id: crypto.randomUUID(), name: "Calvia" }
  ],
  sales: [],
  expenses: [],
  withdrawals: [],
  movements: [],
  historyResetVersion: HISTORY_RESET_VERSION,
  historyClearedAt: new Date().toISOString()
};

let state = loadState();
let activeTab = "dashboard";
let dashboardPeriod = currentMonthKey();
let currentRenderedMonth = currentMonthKey();
let remoteClient = null;
let remoteReady = false;
let applyingRemoteState = false;
let lastRemoteUpdatedAt = null;
let remoteMode = "local";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const money = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const dateFmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" });

saveState();

function remoteConfig() {
  return window.VM_SUPABASE_CONFIG || {};
}

function hasRemoteConfig() {
  const config = remoteConfig();
  const canUseApi = config.apiUrl && window.location.protocol !== "file:";
  return Boolean(canUseApi || (config.url && config.anonKey && window.supabase));
}

function loadState() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return structuredClone(initialState);
  try {
    const parsed = JSON.parse(stored);
    return migrateState({ ...structuredClone(initialState), ...parsed });
  } catch {
    return structuredClone(initialState);
  }
}

function migrateState(loadedState) {
  let nextState = loadedState;
  if (nextState.catalogVersion !== CATALOG_VERSION) {
    nextState = {
      ...nextState,
      catalogVersion: CATALOG_VERSION,
      products: nextState.products?.length ? nextState.products : createCatalogProducts(),
      sales: nextState.sales || [],
      movements: []
    };
  }
  if (nextState.historyResetVersion !== HISTORY_RESET_VERSION) {
    nextState = {
      ...nextState,
      historyResetVersion: HISTORY_RESET_VERSION,
      historyClearedAt: new Date().toISOString()
    };
  }
  return nextState;
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  saveRemoteState();
}

async function saveRemoteState() {
  if (!remoteReady || applyingRemoteState || !remoteClient) return;
  if (remoteMode === "vercel") {
    const response = await fetch(remoteConfig().apiUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: state })
    });
    if (!response.ok) {
      toast("No se pudo sincronizar con Vercel");
      return;
    }
    const result = await response.json();
    lastRemoteUpdatedAt = result.updatedAt || lastRemoteUpdatedAt;
    return;
  }

  const config = remoteConfig();
  const payload = {
    store_id: config.storeId || "vm-vapers-mallorca",
    data: state,
    updated_at: new Date().toISOString()
  };
  const { error } = await remoteClient.from("app_state").upsert(payload, { onConflict: "store_id" });
  if (error) toast("No se pudo sincronizar con la base remota");
}

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(node.dataset.timer);
  node.dataset.timer = setTimeout(() => node.classList.remove("show"), 2600);
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthKeyFromIso(iso) {
  return currentMonthKey(new Date(iso));
}

function monthLabel(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(date);
}

function isToday(iso) {
  return todayKey(new Date(iso)) === todayKey();
}

function isCurrentMonth(iso) {
  const date = new Date(iso);
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

function periodSales() {
  if (dashboardPeriod === "all") return state.sales;
  return state.sales.filter((sale) => monthKeyFromIso(sale.createdAt) === dashboardPeriod);
}

function periodLabel() {
  return dashboardPeriod === "all" ? "todo el historial" : monthLabel(dashboardPeriod);
}

function paymentBucket(payment) {
  return payment === "Efectivo" ? "cash" : "bank";
}

function paymentLabel(payment) {
  return paymentBucket(payment) === "cash" ? "Efectivo" : "Transferencia";
}

function daysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

function productById(id) {
  return state.products.find((product) => product.id === id);
}

function locationById(id) {
  return state.locations.find((location) => location.id === id);
}

function setTab(tabId) {
  activeTab = tabId;
  $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === tabId));
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === tabId));
  $("#viewTitle").textContent = $(`.tab[data-tab="${tabId}"]`).textContent;
  render();
}

function openModal(id) {
  if (id === "saleModal" || id === "stockModal") syncProductSelects();
  if (id === "saleModal" || id === "locationModal") syncLocationSelects();
  if (id === "saleModal") updateSaleDefaults();
  $(`#${id}`).classList.add("open");
  $(`#${id}`).setAttribute("aria-hidden", "false");
}

function closeModal(modal) {
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

function resetProductForm() {
  $("#productModalTitle").textContent = "Nuevo producto";
  $("#productForm").reset();
  $("#productId").value = "";
  $("#productMinStock").value = 5;
}

function editProduct(id) {
  const product = productById(id);
  if (!product) return;
  $("#productModalTitle").textContent = "Editar producto";
  $("#productId").value = product.id;
  $("#productName").value = product.name;
  $("#productFlavor").value = product.flavor || "";
  $("#productCategory").value = product.category || "Desechable";
  $("#productSupplier").value = product.supplier || "";
  $("#productCost").value = product.cost;
  $("#productPrice").value = product.price;
  $("#productStock").value = product.stock;
  $("#productMinStock").value = product.minStock;
  $("#productNotes").value = product.notes || "";
  openModal("productModal");
}

function deleteProduct(id) {
  const product = productById(id);
  if (!product) return;
  const hasSales = state.sales.some((sale) => sale.productId === id);
  if (hasSales) {
    toast("No se elimina: ya tiene ventas registradas. Puedes dejarlo con stock 0.");
    return;
  }
  state.products = state.products.filter((item) => item.id !== id);
  saveState();
  render();
  toast("Producto eliminado");
}

function addMovement(productId, type, quantity, reason, extra = {}) {
  const product = productById(productId);
  if (!product) return;
  state.movements.unshift({
    id: crypto.randomUUID(),
    productId,
    productName: product.name,
    type,
    quantity,
    reason,
    createdAt: new Date().toISOString(),
    ...extra
  });
}

function syncProductSelects() {
  const options = state.products
    .map((product) => `<option value="${product.id}">${escapeHtml(product.name)} (${product.stock} uds)</option>`)
    .join("");
  $("#saleProduct").innerHTML = options || `<option value="">No hay productos</option>`;
  $("#stockProduct").innerHTML = options || `<option value="">No hay productos</option>`;
}

function syncLocationSelects() {
  const options = state.locations
    .map((location) => `<option value="${location.id}">${escapeHtml(location.name)}</option>`)
    .join("");
  $("#saleLocation").innerHTML = options || `<option value="">Agrega una localidad</option>`;
  renderLocationsList();
}

function updateSaleDefaults() {
  const product = productById($("#saleProduct").value);
  if (product) $("#salePrice").value = product.price;
  updateSalePreview();
}

function updateSalePreview() {
  const quantity = Number($("#saleQuantity").value || 0);
  const price = Number($("#salePrice").value || 0);
  $("#salePreview").textContent = `Total: ${money.format(quantity * price)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function render() {
  refreshDashboardMonth();
  renderDashboardPeriodOptions();
  $("#syncBadge").textContent = remoteReady ? (remoteMode === "vercel" ? "Vercel" : "Nube") : hasRemoteConfig() ? "Conectando" : "Local";
  $("#todayBadge").textContent = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "2-digit", month: "short" }).format(new Date());
  renderDashboard();
  renderProducts();
  renderSales();
  renderCash();
  renderHistory();
  syncProductSelects();
  syncLocationSelects();
}

function refreshDashboardMonth() {
  const realCurrentMonth = currentMonthKey();
  if (currentRenderedMonth === realCurrentMonth) return;
  currentRenderedMonth = realCurrentMonth;
  dashboardPeriod = realCurrentMonth;
}

function renderDashboardPeriodOptions() {
  const select = $("#dashboardPeriodSelect");
  const selected = dashboardPeriod;
  const months = new Set([currentMonthKey()]);
  state.sales.forEach((sale) => months.add(monthKeyFromIso(sale.createdAt)));
  const sortedMonths = [...months].sort((a, b) => b.localeCompare(a));
  select.innerHTML = [
    ...sortedMonths.map((month) => `<option value="${month}">${month === currentMonthKey() ? "Mes actual" : monthLabel(month)}</option>`),
    `<option value="all">Todo el historial</option>`
  ].join("");
  select.value = [...sortedMonths, "all"].includes(selected) ? selected : currentMonthKey();
  dashboardPeriod = select.value;
}

function renderDashboard() {
  const selectedSales = periodSales();
  const selectedLabel = periodLabel();
  const salesToday = selectedSales.reduce((sum, sale) => sum + sale.total, 0);
  const profitToday = selectedSales.reduce((sum, sale) => sum + sale.profit, 0);
  const lowStock = state.products.filter((product) => product.stock <= product.minStock);
  const inventoryValue = state.products.reduce((sum, product) => sum + product.stock * product.cost, 0);

  $("#metricSalesLabel").textContent = `Ventas ${selectedLabel}`;
  $("#metricSalesToday").textContent = money.format(salesToday);
  $("#metricSalesCount").textContent = `${selectedSales.length} operaciones`;
  $("#metricProfit").textContent = money.format(profitToday);
  $("#metricProfitLabel").textContent = `Beneficio de ${selectedLabel}`;
  $("#metricAlerts").textContent = lowStock.length;
  $("#metricInventoryValue").textContent = money.format(inventoryValue);
  $("#topProductsPeriod").textContent = selectedLabel;
  $("#locationStatsPeriod").textContent = selectedLabel;

  $("#lowStockList").innerHTML = lowStock.length
    ? lowStock.map((product) => `
      <div class="list-item">
        <div>
          <div class="item-title">${escapeHtml(product.name)}</div>
          <div class="item-meta">${escapeHtml(product.flavor || product.category)} · minimo ${product.minStock}</div>
        </div>
        <span class="pill danger">${product.stock} uds</span>
      </div>
    `).join("")
    : `<div class="empty">No hay productos bajo minimo.</div>`;

  const totals = new Map();
  selectedSales.forEach((sale) => {
    const current = totals.get(sale.productId) || { name: sale.productName, units: 0, total: 0 };
    current.units += sale.quantity;
    current.total += sale.total;
    totals.set(sale.productId, current);
  });
  const top = [...totals.values()].sort((a, b) => b.units - a.units).slice(0, 5);
  $("#topProducts").innerHTML = top.length
    ? top.map((item, index) => `
      <div class="list-item">
        <div>
          <div class="item-title">${index + 1}. ${escapeHtml(item.name)}</div>
          <div class="item-meta">${item.units} uds · ${money.format(item.total)}</div>
        </div>
        <span class="pill ok">${item.units}</span>
      </div>
    `).join("")
    : `<div class="empty">Todavia no hay ventas para calcular ranking.</div>`;

  const margin = state.products.length
    ? state.products.reduce((sum, product) => sum + (product.price - product.cost) / Math.max(product.price, 1), 0) / state.products.length
    : 0;
  const totalUnits = state.products.reduce((sum, product) => sum + product.stock, 0);
  const best = top[0]?.name || "Sin datos";
  $("#insights").innerHTML = `
    <div class="insight"><strong>Margen medio</strong><span>${Math.round(margin * 100)}% sobre precio venta</span></div>
    <div class="insight"><strong>Unidades en stock</strong><span>${totalUnits} unidades disponibles</span></div>
    <div class="insight"><strong>Producto lider</strong><span>${escapeHtml(best)}</span></div>
  `;

  renderLocationStats();
}

function renderLocationStats() {
  const totals = new Map();
  const selectedSales = periodSales();
  selectedSales.forEach((sale) => {
    const name = sale.locationName || "Sin localidad";
    const current = totals.get(name) || { name, count: 0, total: 0 };
    current.count += 1;
    current.total += sale.total;
    totals.set(name, current);
  });

  const rows = [...totals.values()].sort((a, b) => b.count - a.count);
  const totalSales = selectedSales.length;
  $("#locationStats").innerHTML = rows.length
    ? rows.map((row) => {
      const percent = Math.round((row.count / totalSales) * 100);
      return `
        <div class="location-row">
          <div>
            <div class="item-title">${escapeHtml(row.name)}</div>
            <div class="item-meta">${row.count} ventas · ${money.format(row.total)}</div>
          </div>
          <div class="bar"><div class="bar-fill" style="width: ${percent}%"></div></div>
          <span class="pill ok">${percent}%</span>
        </div>
      `;
    }).join("")
    : `<div class="empty">Cuando registres ventas con localidad, veras el porcentaje aqui.</div>`;
}

function renderProducts() {
  const query = $("#productSearch").value?.toLowerCase() || "";
  const products = state.products.filter((product) =>
    [product.name, product.flavor, product.category, product.supplier].join(" ").toLowerCase().includes(query)
  );

  $("#productsList").innerHTML = products.length
    ? products.map((product) => {
      const stockClass = product.stock <= product.minStock ? "danger" : product.stock <= product.minStock * 2 ? "warn" : "ok";
      return `
        <article class="product-card">
          <div class="product-top">
            <div>
              <h4>${escapeHtml(product.name)}</h4>
              <div class="item-meta">${escapeHtml(product.flavor || "Sin sabor")} · ${escapeHtml(product.category)}</div>
            </div>
            <span class="pill ${stockClass}">${product.stock} uds</span>
          </div>
          <div class="product-stats">
            <div><span>Coste</span><strong>${money.format(product.cost)}</strong></div>
            <div><span>Venta</span><strong>${money.format(product.price)}</strong></div>
            <div><span>Margen</span><strong>${money.format(product.price - product.cost)}</strong></div>
          </div>
          <div class="item-meta">Proveedor: ${escapeHtml(product.supplier || "Sin registrar")}</div>
          <div class="product-actions">
            <button class="secondary-btn" onclick="editProduct('${product.id}')">Editar</button>
            <button class="secondary-btn" onclick="quickStock('${product.id}')">Stock</button>
            <button class="secondary-btn" onclick="deleteProduct('${product.id}')">Eliminar</button>
          </div>
        </article>
      `;
    }).join("")
    : `<div class="empty">No hay productos. Crea el primero para empezar.</div>`;
}

function renderSales() {
  const total = state.sales.reduce((sum, sale) => sum + sale.total, 0);
  $("#salesTotalLabel").textContent = `${state.sales.length} ventas · ${money.format(total)}`;
  $("#salesList").innerHTML = state.sales.length
    ? state.sales.slice(0, 80).map((sale) => `
      <div class="table-row">
        <div>
          <div class="item-title">${escapeHtml(sale.productName)} x${sale.quantity}</div>
          <div class="item-meta">Localidad: ${escapeHtml(sale.locationName || "Sin localidad")}</div>
          <div class="item-meta">${dateFmt.format(new Date(sale.createdAt))} · ${escapeHtml(paymentLabel(sale.payment))} ${sale.note ? "· " + escapeHtml(sale.note) : ""}</div>
        </div>
        <div class="row-actions">
          <span class="pill ok">${money.format(sale.total)}</span>
          <button class="mini-btn danger-btn" type="button" data-delete-sale="${sale.id}">Eliminar</button>
        </div>
      </div>
    `).join("")
    : `<div class="empty">Todavia no hay ventas registradas.</div>`;
}

function renderCash() {
  const paymentTotals = { cash: 0, bank: 0 };
  state.sales.forEach((sale) => {
    paymentTotals[paymentBucket(sale.payment)] += sale.total;
  });
  state.expenses.forEach((expense) => {
    paymentTotals[paymentBucket(expense.payment)] -= expense.amount;
  });
  state.withdrawals.forEach((withdrawal) => {
    paymentTotals[paymentBucket(withdrawal.payment)] -= withdrawal.amount;
  });
  const totalCash = paymentTotals.cash + paymentTotals.bank;
  $("#cashIncome").textContent = money.format(totalCash);
  $("#cashExpenses").textContent = money.format(paymentTotals.cash);
  $("#cashBalance").textContent = money.format(paymentTotals.bank);

  const movements = [
    ...state.sales.map((sale) => ({ id: sale.id, type: "sale", kind: "Ingreso", label: sale.productName, amount: sale.total, payment: paymentLabel(sale.payment), createdAt: sale.createdAt })),
    ...state.expenses.map((expense) => ({ id: expense.id, type: "expense", kind: "Gasto", label: expense.concept, amount: -expense.amount, payment: paymentLabel(expense.payment), createdAt: expense.createdAt })),
    ...state.withdrawals.map((withdrawal) => ({ id: withdrawal.id, type: "withdrawal", kind: "Retiro", label: withdrawal.concept, amount: -withdrawal.amount, payment: paymentLabel(withdrawal.payment), createdAt: withdrawal.createdAt }))
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  $("#cashList").innerHTML = movements.length
    ? movements.slice(0, 80).map((item) => `
      <div class="table-row">
        <div>
          <div class="item-title">${escapeHtml(item.kind)} · ${escapeHtml(item.label)}</div>
          <div class="item-meta">${dateFmt.format(new Date(item.createdAt))} · ${escapeHtml(item.payment)}</div>
        </div>
        <div class="row-actions">
          <span class="pill ${item.amount >= 0 ? "ok" : "danger"}">${money.format(item.amount)}</span>
          <button class="mini-btn danger-btn" type="button" data-delete-cash="${item.id}" data-cash-type="${item.type}">Eliminar</button>
        </div>
      </div>
    `).join("")
    : `<div class="empty">Sin movimientos de caja.</div>`;
}

function renderHistory() {
  const clearedAt = state.historyClearedAt ? new Date(state.historyClearedAt) : null;
  const history = [
    ...state.sales.map((sale) => ({ type: "Venta", label: `${sale.productName} x${sale.quantity} · ${sale.locationName || "Sin localidad"}`, amount: sale.total, createdAt: sale.createdAt })),
    ...state.expenses.map((expense) => ({ type: "Gasto", label: expense.concept, amount: -expense.amount, createdAt: expense.createdAt })),
    ...state.withdrawals.map((withdrawal) => ({ type: "Retiro ganancias", label: withdrawal.concept, amount: -withdrawal.amount, createdAt: withdrawal.createdAt })),
    ...state.movements.map((movement) => ({ type: movement.type === "in" ? "Entrada stock" : "Salida stock", label: `${movement.productName} x${movement.quantity} · ${movement.reason || "Sin motivo"}`, createdAt: movement.createdAt }))
  ]
    .filter((item) => !clearedAt || new Date(item.createdAt) > clearedAt)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  $("#historyList").innerHTML = history.length
    ? history.slice(0, 120).map((item) => `
      <div class="table-row">
        <div>
          <div class="item-title">${escapeHtml(item.type)}</div>
          <div class="item-meta">${escapeHtml(item.label)} · ${dateFmt.format(new Date(item.createdAt))}</div>
        </div>
        ${typeof item.amount === "number" ? `<span class="pill ${item.amount >= 0 ? "ok" : "danger"}">${money.format(item.amount)}</span>` : ""}
      </div>
    `).join("")
    : `<div class="empty">El historial aparecera cuando registres movimientos.</div>`;
}

function renderLocationsList() {
  const usedLocationIds = new Set(state.sales.map((sale) => sale.locationId).filter(Boolean));
  $("#locationsList").innerHTML = state.locations.length
    ? state.locations.map((location) => `
      <div class="list-item">
        <div>
          <div class="item-title">${escapeHtml(location.name)}</div>
          <div class="item-meta">${usedLocationIds.has(location.id) ? "Con ventas registradas" : "Sin ventas todavia"}</div>
        </div>
        <button class="mini-btn" type="button" onclick="deleteLocation('${location.id}')">Eliminar</button>
      </div>
    `).join("")
    : `<div class="empty">Agrega localidades para seleccionarlas rapido al vender.</div>`;
}

function deleteLocation(id) {
  const used = state.sales.some((sale) => sale.locationId === id);
  if (used) return toast("No se elimina: ya tiene ventas registradas.");
  state.locations = state.locations.filter((location) => location.id !== id);
  saveState();
  render();
  toast("Localidad eliminada");
}

function deleteSale(id) {
  const sale = state.sales.find((item) => item.id === id);
  if (!sale) return;
  const product = productById(sale.productId);
  if (product) {
    product.stock += sale.quantity;
    addMovement(product.id, "in", sale.quantity, "Venta eliminada");
  }
  state.sales = state.sales.filter((item) => item.id !== id);
  let removedLegacyMovement = false;
  state.movements = state.movements.filter((movement) => {
    if (movement.relatedSaleId === id) return false;
    const matchesLegacySale =
      !movement.relatedSaleId &&
      movement.reason === "Venta" &&
      movement.productId === sale.productId &&
      movement.quantity === sale.quantity;
    if (matchesLegacySale && !removedLegacyMovement) {
      removedLegacyMovement = true;
      return false;
    }
    return true;
  });
  saveState();
  render();
  toast(product ? "Venta eliminada y stock restaurado" : "Venta eliminada");
}

function deleteExpense(id) {
  const expense = state.expenses.find((item) => item.id === id);
  if (!expense) return;
  state.expenses = state.expenses.filter((item) => item.id !== id);
  saveState();
  render();
  toast("Gasto eliminado");
}

function deleteWithdrawal(id) {
  const withdrawal = state.withdrawals.find((item) => item.id === id);
  if (!withdrawal) return;
  state.withdrawals = state.withdrawals.filter((item) => item.id !== id);
  saveState();
  render();
  toast("Retiro eliminado");
}

function requestDeleteConfirmation(button, onConfirm) {
  if (button.dataset.confirmed === "true") {
    onConfirm();
    return;
  }
  button.dataset.confirmed = "true";
  button.textContent = "Confirmar eliminar";
  button.classList.add("confirming");
  setTimeout(() => {
    if (!button.isConnected) return;
    button.dataset.confirmed = "false";
    button.textContent = "Eliminar";
    button.classList.remove("confirming");
  }, 3500);
}

function quickStock(id) {
  $("#stockProduct").value = id;
  openModal("stockModal");
}

function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `vape-stock-copia-${todayKey()}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!Array.isArray(imported.products)) throw new Error("Formato invalido");
      state = { ...structuredClone(initialState), ...imported };
      saveState();
      render();
      toast("Copia importada correctamente");
    } catch {
      toast("No se pudo importar el archivo");
    }
  };
  reader.readAsText(file);
}

async function initRemoteSync() {
  if (!hasRemoteConfig()) {
    render();
    return;
  }

  const config = remoteConfig();
  if (config.apiUrl && window.location.protocol !== "file:") {
    remoteMode = "vercel";
    remoteClient = true;
    const response = await fetch(config.apiUrl);
    if (!response.ok) {
      toast("No se pudo conectar con Vercel");
      return;
    }
    const remoteState = await response.json();
    remoteReady = true;
    render();

    if (remoteState?.data) {
      applyingRemoteState = true;
      state = migrateState({ ...structuredClone(initialState), ...remoteState.data });
      lastRemoteUpdatedAt = remoteState.updatedAt;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      applyingRemoteState = false;
      render();
      toast("Datos sincronizados desde Vercel");
    } else {
      await saveRemoteState();
      toast("Base de Vercel inicializada con tus datos");
    }

    startVercelPolling();
    return;
  }

  remoteMode = "supabase";
  remoteClient = window.supabase.createClient(config.url, config.anonKey);
  const storeId = config.storeId || "vm-vapers-mallorca";
  const { data, error } = await remoteClient
    .from("app_state")
    .select("data, updated_at")
    .eq("store_id", storeId)
    .maybeSingle();

  if (error) {
    toast("No se pudo conectar con la base remota");
    return;
  }

  remoteReady = true;
  render();
  if (data?.data) {
    applyingRemoteState = true;
    state = migrateState({ ...structuredClone(initialState), ...data.data });
    lastRemoteUpdatedAt = data.updated_at;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    applyingRemoteState = false;
    render();
    toast("Datos sincronizados desde la nube");
  } else {
    await saveRemoteState();
    toast("Base remota inicializada con tus datos");
  }

  remoteClient
    .channel(`app_state:${storeId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "app_state", filter: `store_id=eq.${storeId}` },
      (payload) => {
        const updatedAt = payload.new?.updated_at;
        if (!payload.new?.data || updatedAt === lastRemoteUpdatedAt) return;
        applyingRemoteState = true;
        state = migrateState({ ...structuredClone(initialState), ...payload.new.data });
        lastRemoteUpdatedAt = updatedAt;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        applyingRemoteState = false;
        render();
        toast("Datos actualizados en tiempo real");
      }
    )
    .subscribe();
}

function startVercelPolling() {
  setInterval(async () => {
    if (!remoteReady || remoteMode !== "vercel" || applyingRemoteState) return;
    const response = await fetch(remoteConfig().apiUrl);
    if (!response.ok) return;
    const remoteState = await response.json();
    if (!remoteState?.data || remoteState.updatedAt === lastRemoteUpdatedAt) return;

    applyingRemoteState = true;
    state = migrateState({ ...structuredClone(initialState), ...remoteState.data });
    lastRemoteUpdatedAt = remoteState.updatedAt;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    applyingRemoteState = false;
    render();
    toast("Datos actualizados desde otro dispositivo");
  }, 5000);
}

document.addEventListener("click", (event) => {
  const tab = event.target.closest("[data-tab]");
  const jump = event.target.closest("[data-tab-jump]");
  const opener = event.target.closest("[data-open-modal]");
  const close = event.target.closest("[data-close-modal]");
  const saleDelete = event.target.closest("[data-delete-sale]");
  const cashDelete = event.target.closest("[data-delete-cash]");
  if (tab) setTab(tab.dataset.tab);
  if (jump) setTab(jump.dataset.tabJump);
  if (saleDelete) {
    requestDeleteConfirmation(saleDelete, () => deleteSale(saleDelete.dataset.deleteSale));
  }
  if (cashDelete) {
    requestDeleteConfirmation(cashDelete, () => {
      if (cashDelete.dataset.cashType === "sale") deleteSale(cashDelete.dataset.deleteCash);
      if (cashDelete.dataset.cashType === "expense") deleteExpense(cashDelete.dataset.deleteCash);
      if (cashDelete.dataset.cashType === "withdrawal") deleteWithdrawal(cashDelete.dataset.deleteCash);
    });
  }
  if (opener) {
    if (opener.dataset.openModal === "productModal") resetProductForm();
    openModal(opener.dataset.openModal);
  }
  if (close) closeModal(close.closest(".modal"));
  if (event.target.classList.contains("modal")) closeModal(event.target);
});

$("#productForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = $("#productId").value || crypto.randomUUID();
  const existing = productById(id);
  const product = {
    id,
    name: $("#productName").value.trim(),
    flavor: $("#productFlavor").value.trim(),
    category: $("#productCategory").value,
    supplier: $("#productSupplier").value.trim(),
    cost: Number($("#productCost").value),
    price: Number($("#productPrice").value),
    stock: Number($("#productStock").value),
    minStock: Number($("#productMinStock").value),
    notes: $("#productNotes").value.trim(),
    createdAt: existing?.createdAt || new Date().toISOString()
  };

  if (existing) {
    const diff = product.stock - existing.stock;
    Object.assign(existing, product);
    if (diff !== 0) addMovement(product.id, diff > 0 ? "in" : "out", Math.abs(diff), "Ajuste desde ficha");
  } else {
    state.products.unshift(product);
    if (product.stock > 0) addMovement(product.id, "in", product.stock, "Alta de producto");
  }
  saveState();
  closeModal($("#productModal"));
  render();
  toast("Producto guardado");
});

$("#saleForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const product = productById($("#saleProduct").value);
  const quantity = Number($("#saleQuantity").value);
  const unitPrice = Number($("#salePrice").value);
  const location = locationById($("#saleLocation").value);
  if (!product) return toast("Selecciona un producto valido");
  if (!location) return toast("Agrega o selecciona una localidad");
  if (quantity > product.stock) return toast(`Stock insuficiente: quedan ${product.stock} unidades`);

  product.stock -= quantity;
  const sale = {
    id: crypto.randomUUID(),
    productId: product.id,
    productName: product.name,
    quantity,
    unitPrice,
    total: quantity * unitPrice,
    cost: quantity * product.cost,
    profit: quantity * (unitPrice - product.cost),
    payment: $("#salePayment").value,
    locationId: location.id,
    locationName: location.name,
    note: $("#saleNote").value.trim(),
    createdAt: new Date().toISOString()
  };
  state.sales.unshift(sale);
  addMovement(product.id, "out", quantity, "Venta", { relatedSaleId: sale.id });
  saveState();
  $("#saleForm").reset();
  closeModal($("#saleModal"));
  render();
  toast("Venta registrada y stock descontado");
});

$("#stockForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const product = productById($("#stockProduct").value);
  const quantity = Number($("#stockQuantity").value);
  const type = $("#stockType").value;
  if (!product) return toast("Selecciona un producto valido");
  if (type === "out" && quantity > product.stock) return toast(`Stock insuficiente: quedan ${product.stock} unidades`);
  product.stock += type === "in" ? quantity : -quantity;
  addMovement(product.id, type, quantity, $("#stockReason").value.trim());
  saveState();
  $("#stockForm").reset();
  closeModal($("#stockModal"));
  render();
  toast("Movimiento de stock guardado");
});

$("#expenseForm").addEventListener("submit", (event) => {
  event.preventDefault();
  state.expenses.unshift({
    id: crypto.randomUUID(),
    concept: $("#expenseConcept").value.trim(),
    amount: Number($("#expenseAmount").value),
    payment: $("#expensePayment").value,
    createdAt: new Date().toISOString()
  });
  saveState();
  $("#expenseForm").reset();
  closeModal($("#expenseModal"));
  render();
  toast("Gasto registrado");
});

$("#locationForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#locationName").value.trim();
  if (!name) return;
  const exists = state.locations.some((location) => location.name.toLowerCase() === name.toLowerCase());
  if (exists) return toast("Esa localidad ya existe");
  state.locations.push({ id: crypto.randomUUID(), name });
  saveState();
  $("#locationForm").reset();
  render();
  toast("Localidad agregada");
});

$("#withdrawalForm").addEventListener("submit", (event) => {
  event.preventDefault();
  state.withdrawals.unshift({
    id: crypto.randomUUID(),
    concept: $("#withdrawalConcept").value.trim(),
    amount: Number($("#withdrawalAmount").value),
    payment: $("#withdrawalPayment").value,
    createdAt: new Date().toISOString()
  });
  saveState();
  $("#withdrawalForm").reset();
  closeModal($("#withdrawalModal"));
  render();
  toast("Retiro registrado");
});

$("#saleProduct").addEventListener("change", updateSaleDefaults);
$("#saleQuantity").addEventListener("input", updateSalePreview);
$("#salePrice").addEventListener("input", updateSalePreview);
$("#productSearch").addEventListener("input", renderProducts);
$("#dashboardPeriodSelect").addEventListener("change", (event) => {
  dashboardPeriod = event.target.value;
  renderDashboard();
});
$("#exportBtn").addEventListener("click", exportData);
$("#importInput").addEventListener("change", (event) => event.target.files[0] && importData(event.target.files[0]));

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

setInterval(() => {
  const realCurrentMonth = currentMonthKey();
  if (currentRenderedMonth !== realCurrentMonth) render();
}, 60 * 1000);

render();
initRemoteSync();
