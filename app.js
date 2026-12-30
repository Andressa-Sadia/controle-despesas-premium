"use strict";

const STORAGE_KEY = "controle-despesas-premium:v1";
const CATEGORIES = ["Alimentação","Transporte","Moradia","Contas","Saúde","Lazer","Compras","Outros"];
const CATEGORY_ICONS = {"Alimentação":"🍽️","Transporte":"🚌","Moradia":"🏠","Contas":"🧾","Saúde":"💊","Lazer":"🎬","Compras":"🛍️","Outros":"✨"};
const PAYMENTS = ["Pix","Cartão","Dinheiro","Boleto","Outro"];

const $ = (id) => document.getElementById(id);
const els = {
  monthTitle:$("monthTitle"), monthTotal:$("monthTotal"), monthCount:$("monthCount"),
  paidTotal:$("paidTotal"), pendingTotal:$("pendingTotal"), dailyAverage:$("dailyAverage"),
  paidBarFill:$("paidBarFill"), categoryChart:$("categoryChart"), budgetList:$("budgetList"),
  expenseList:$("expenseList"), emptyState:$("emptyState"), searchInput:$("searchInput"),
  clearFilterBtn:$("clearFilterBtn"), dialog:$("expenseDialog"), form:$("expenseForm"),
  dialogTitle:$("dialogTitle"), expenseId:$("expenseId"), amount:$("expenseAmount"),
  description:$("expenseDescription"), category:$("expenseCategory"), payment:$("expensePayment"),
  date:$("expenseDate"), paid:$("expensePaid"), deleteBtn:$("deleteExpenseBtn"),
  budgetCategory:$("budgetCategory"), budgetAmount:$("budgetAmount"), toast:$("toast")
};

let state = loadState();
let currentMonth = monthKey(new Date());
let activeCategory = "";
let toastTimer = null;

function defaultState(){ return {expenses:[], budgets:{}, theme:"light"}; }
function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      expenses:Array.isArray(parsed.expenses) ? parsed.expenses.filter(validExpense) : [],
      budgets:parsed.budgets && typeof parsed.budgets === "object" ? parsed.budgets : {},
      theme:parsed.theme === "dark" ? "dark" : "light"
    };
  }catch{ return defaultState(); }
}
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function validExpense(e){
  return e && typeof e.id === "string" && typeof e.description === "string" &&
    Number.isInteger(e.amountCents) && e.amountCents > 0 &&
    CATEGORIES.includes(e.category) && PAYMENTS.includes(e.paymentMethod) &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.paid === "boolean";
}
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,9); }
function pad(n){ return String(n).padStart(2,"0"); }
function dateKey(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function monthKey(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}`; }
function parseDateKey(key){ const [y,m,d]=key.split("-").map(Number); return new Date(y,m-1,d); }
function addMonths(month, delta){
  const [y,m]=month.split("-").map(Number);
  const d=new Date(y,m-1+delta,1);
  return monthKey(d);
}
function addMonthsToDate(key, delta){
  const d=parseDateKey(key);
  const day=d.getDate();
  d.setDate(1); d.setMonth(d.getMonth()+delta);
  const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
  d.setDate(Math.min(day,last));
  return dateKey(d);
}
function money(cents){
  return (cents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
}
function parseMoneyToCents(value){
  if(typeof value !== "string") return null;
  let v=value.trim().replace(/[R$\s]/g,"");
  if(!v) return null;
  if(v.includes(",")) v=v.replace(/\./g,"").replace(",",".");
  const n=Number(v);
  if(!Number.isFinite(n) || n<=0) return null;
  return Math.round(n*100);
}
function centsToInput(cents){ return (cents/100).toFixed(2).replace(".",","); }
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function monthExpenses(){ return state.expenses.filter(e=>e.date.startsWith(currentMonth)); }
function visibleExpenses(){
  const q=els.searchInput.value.trim().toLocaleLowerCase("pt-BR");
  return monthExpenses()
    .filter(e=>!activeCategory || e.category===activeCategory)
    .filter(e=>!q || e.description.toLocaleLowerCase("pt-BR").includes(q) || e.category.toLocaleLowerCase("pt-BR").includes(q))
    .sort((a,b)=>b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
function showToast(message){
  els.toast.textContent=message;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>els.toast.classList.remove("show"),2600);
}

function render(){
  document.documentElement.dataset.theme=state.theme;
  $("themeBtn").textContent=state.theme==="dark" ? "☀️" : "🌙";
  const [y,m]=currentMonth.split("-").map(Number);
  const monthDate=new Date(y,m-1,1);
  els.monthTitle.textContent=monthDate.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});

  const expenses=monthExpenses();
  const total=expenses.reduce((s,e)=>s+e.amountCents,0);
  const paid=expenses.filter(e=>e.paid).reduce((s,e)=>s+e.amountCents,0);
  const pending=total-paid;
  const daysInMonth=new Date(y,m,0).getDate();
  const isCurrent=currentMonth===monthKey(new Date());
  const divisor=isCurrent ? Math.max(1,new Date().getDate()) : daysInMonth;

  els.monthTotal.textContent=money(total);
  els.monthCount.textContent=expenses.length===0 ? "Nenhum lançamento" :
    `${expenses.length} lançamento${expenses.length>1?"s":""} neste mês`;
  els.paidTotal.textContent=money(paid);
  els.pendingTotal.textContent=money(pending);
  els.dailyAverage.textContent=money(Math.round(total/divisor));
  els.paidBarFill.style.width=total ? `${Math.round(paid/total*100)}%` : "0%";
  els.clearFilterBtn.hidden=!activeCategory;

  renderCategories(expenses,total);
  renderBudgets(expenses);
  renderList();
}

function categoryTotals(expenses){
  const map=Object.fromEntries(CATEGORIES.map(c=>[c,0]));
  expenses.forEach(e=>{ map[e.category]+=e.amountCents; });
  return map;
}
function renderCategories(expenses,total){
  const totals=categoryTotals(expenses);
  const rows=CATEGORIES.filter(c=>totals[c]>0).sort((a,b)=>totals[b]-totals[a]);
  if(!rows.length){
    els.categoryChart.innerHTML='<p class="hint">Sem gastos neste mês. Quando lançar, o gráfico aparece aqui.</p>';
    return;
  }
  els.categoryChart.innerHTML=rows.map(cat=>{
    const pct=total ? Math.round(totals[cat]/total*100) : 0;
    return `<button type="button" class="category-row ${activeCategory===cat?"active":""}" data-category="${escapeHtml(cat)}" aria-pressed="${activeCategory===cat}">
      <span class="category-meta"><span>${CATEGORY_ICONS[cat]} ${escapeHtml(cat)} · ${pct}%</span><span>${money(totals[cat])}</span></span>
      <span class="bar"><span style="width:${pct}%"></span></span>
    </button>`;
  }).join("");
  els.categoryChart.querySelectorAll("[data-category]").forEach(btn=>{
    btn.addEventListener("click",()=>{
      activeCategory=activeCategory===btn.dataset.category ? "" : btn.dataset.category;
      render();
    });
  });
}

function renderBudgets(expenses){
  const totals=categoryTotals(expenses);
  const cats=CATEGORIES.filter(c=>Number(state.budgets[c])>0);
  if(!cats.length){
    els.budgetList.innerHTML='<p class="hint">Nenhum orçamento definido. Defina um limite por categoria abaixo.</p>';
    return;
  }
  els.budgetList.innerHTML=cats.map(cat=>{
    const limit=Number(state.budgets[cat]);
    const spent=totals[cat]||0;
    const pct=Math.min(100,Math.round(spent/limit*100));
    const over=spent>limit;
    return `<div class="budget-row">
      <div class="category-meta"><span>${CATEGORY_ICONS[cat]} ${escapeHtml(cat)}</span><span>${money(spent)} de ${money(limit)}</span></div>
      <div class="bar ${over?"over":""}"><span style="width:${pct}%"></span></div>
      <p class="hint">${over ? `⚠️ Passou ${money(spent-limit)} do limite` : `Restam ${money(limit-spent)} (${pct}% usado)`}</p>
    </div>`;
  }).join("");
}

function dueBadge(expense){
  if(expense.paid) return '<span class="badge paid">Pago</span>';
  const today=parseDateKey(dateKey(new Date()));
  const due=parseDateKey(expense.date);
  const diff=Math.round((due-today)/86400000);
  if(diff<0) return `<span class="badge overdue">Vencido há ${Math.abs(diff)} dia${Math.abs(diff)>1?"s":""}</span>`;
  if(diff===0) return '<span class="badge pending">Vence hoje</span>';
  if(diff===1) return '<span class="badge pending">Vence amanhã</span>';
  return `<span class="badge pending">Vence em ${diff} dias</span>`;
}

function renderList(){
  const expenses=visibleExpenses();
  els.emptyState.hidden=expenses.length>0;
  if(!expenses.length){
    els.expenseList.innerHTML = (activeCategory || els.searchInput.value.trim())
      ? '<p class="hint">Nenhum lançamento encontrado com esse filtro/busca.</p>' : "";
    els.emptyState.hidden=!!(activeCategory || els.searchInput.value.trim());
    return;
  }
  const groups=new Map();
  expenses.forEach(e=>{
    if(!groups.has(e.date)) groups.set(e.date,[]);
    groups.get(e.date).push(e);
  });
  els.expenseList.innerHTML=[...groups.entries()].map(([date,items])=>{
    const label=parseDateKey(date).toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"short"});
    return `<div class="day-title">${escapeHtml(label)}</div>` + items.map(e=>`
      <article class="expense" data-id="${escapeHtml(e.id)}">
        <div class="cat-icon" aria-hidden="true">${CATEGORY_ICONS[e.category]}</div>
        <div class="expense-main">
          <strong>${escapeHtml(e.description)}</strong>
          <div class="expense-meta"><span>${escapeHtml(e.category)}</span><span>·</span><span>${escapeHtml(e.paymentMethod)}</span>${dueBadge(e)}</div>
        </div>
        <div class="expense-side">
          <span class="amount">${money(e.amountCents)}</span>
          <span class="row-actions">
            ${e.paid ? "" : `<button type="button" class="mini-btn pay" data-action="pay">✓ Pagar</button>`}
            <button type="button" class="mini-btn" data-action="repeat" title="Repetir no mês seguinte">↻ Mês que vem</button>
            <button type="button" class="mini-btn" data-action="edit">Editar</button>
          </span>
        </div>
      </article>`).join("");
  }).join("");

  els.expenseList.querySelectorAll(".expense").forEach(row=>{
    const id=row.dataset.id;
    row.querySelector('[data-action="edit"]').addEventListener("click",()=>openDialog(id));
    row.querySelector('[data-action="repeat"]').addEventListener("click",()=>repeatExpense(id));
    const pay=row.querySelector('[data-action="pay"]');
    if(pay) pay.addEventListener("click",()=>markPaid(id));
  });
}

function fillSelect(select, options){
  select.innerHTML=options.map(o=>`<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("");
}
function openDialog(id){
  const expense=id ? state.expenses.find(e=>e.id===id) : null;
  els.dialogTitle.textContent=expense ? "Editar gasto" : "Lançar gasto";
  els.expenseId.value=expense ? expense.id : "";
  els.amount.value=expense ? centsToInput(expense.amountCents) : "";
  els.description.value=expense ? expense.description : "";
  els.category.value=expense ? expense.category : "Outros";
  els.payment.value=expense ? expense.paymentMethod : "Pix";
  els.date.value=expense ? expense.date : dateKey(new Date());
  els.paid.checked=expense ? expense.paid : els.date.value<=dateKey(new Date());
  els.deleteBtn.hidden=!expense;
  if(typeof els.dialog.showModal==="function") els.dialog.showModal();
  else els.dialog.setAttribute("open","");
  setTimeout(()=>els.amount.focus(),50);
}
function closeDialog(){
  if(els.dialog.open && typeof els.dialog.close==="function") els.dialog.close();
  else els.dialog.removeAttribute("open");
}
function markPaid(id){
  const e=state.expenses.find(x=>x.id===id);
  if(!e) return;
  e.paid=true; saveState(); render(); showToast("Marcado como pago ✅");
}
function repeatExpense(id){
  const e=state.expenses.find(x=>x.id===id);
  if(!e) return;
  const copy={...e,id:uid(),date:addMonthsToDate(e.date,1),paid:false};
  state.expenses.push(copy); saveState(); render();
  showToast(`Repetido para ${parseDateKey(copy.date).toLocaleDateString("pt-BR")} ↻`);
}

function download(filename, content, type){
  const blob=new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),500);
}
function csvCell(v){ return `"${String(v).replace(/"/g,'""')}"`; }
function exportCsv(){
  const rows=[["Data","Descrição","Categoria","Forma de pagamento","Situação","Valor (R$)"]];
  [...state.expenses].sort((a,b)=>a.date.localeCompare(b.date)).forEach(e=>{
    rows.push([e.date,e.description,e.category,e.paymentMethod,e.paid?"Pago":"A pagar",(e.amountCents/100).toFixed(2).replace(".",",")]);
  });
  download("controle-de-despesas.csv","\uFEFF"+rows.map(r=>r.map(csvCell).join(";")).join("\n"),"text/csv;charset=utf-8");
  showToast("CSV exportado 📄");
}
function exportJson(){
  download("controle-de-despesas-backup.json",JSON.stringify({app:"controle-despesas-premium",version:1,exportedAt:new Date().toISOString(),expenses:state.expenses,budgets:state.budgets},null,2),"application/json");
  showToast("Backup JSON exportado 💾");
}
async function importJson(file){
  try{
    const parsed=JSON.parse(await file.text());
    const expenses=Array.isArray(parsed) ? parsed : parsed.expenses;
    if(!Array.isArray(expenses) || !expenses.every(validExpense)) throw new Error("formato inválido");
    if(!confirm(`Importar ${expenses.length} lançamento(s)? Isso substitui os dados atuais deste navegador.`)) return;
    state.expenses=expenses;
    state.budgets=parsed.budgets && typeof parsed.budgets==="object" ? parsed.budgets : {};
    saveState(); render(); showToast("Backup importado ✅");
  }catch{ alert("Não consegui importar: arquivo JSON inválido ou fora do formato do backup."); }
}
function loadSample(){
  if(state.expenses.length && !confirm("Carregar dados de exemplo? Eles serão adicionados aos lançamentos atuais.")) return;
  const today=new Date();
  const mk=(offset,description,amountCents,category,paymentMethod,paid)=>{
    const d=new Date(today); d.setDate(d.getDate()+offset);
    return {id:uid(),description,amountCents,category,paymentMethod,date:dateKey(d),paid};
  };
  state.expenses.push(
    mk(-2,"Mercado da semana",18490,"Alimentação","Pix",true),
    mk(-1,"Transporte",3200,"Transporte","Pix",true),
    mk(0,"Almoço",3890,"Alimentação","Cartão",true),
    mk(3,"Conta de internet",9990,"Contas","Boleto",false),
    mk(7,"Farmácia",6450,"Saúde","Cartão",false)
  );
  if(!state.budgets["Alimentação"]) state.budgets["Alimentação"]=80000;
  if(!state.budgets["Contas"]) state.budgets["Contas"]=50000;
  currentMonth=monthKey(today);
  saveState(); render(); showToast("Dados de exemplo carregados ✨");
}

function init(){
  fillSelect(els.category,CATEGORIES);
  fillSelect(els.payment,PAYMENTS);
  fillSelect(els.budgetCategory,CATEGORIES);

  $("newExpenseBtn").addEventListener("click",()=>openDialog());
  $("fabBtn").addEventListener("click",()=>openDialog());
  $("emptyNewBtn").addEventListener("click",()=>openDialog());
  $("closeDialogBtn").addEventListener("click",closeDialog);
  $("cancelDialogBtn").addEventListener("click",closeDialog);
  $("prevMonthBtn").addEventListener("click",()=>{ currentMonth=addMonths(currentMonth,-1); render(); });
  $("nextMonthBtn").addEventListener("click",()=>{ currentMonth=addMonths(currentMonth,1); render(); });
  $("themeBtn").addEventListener("click",()=>{
    state.theme=state.theme==="dark" ? "light" : "dark";
    saveState(); render();
  });
  els.searchInput.addEventListener("input",renderList);
  els.clearFilterBtn.addEventListener("click",()=>{ activeCategory=""; render(); });

  document.querySelectorAll("[data-date-offset]").forEach(btn=>{
    btn.addEventListener("click",()=>{
      const d=new Date(); d.setDate(d.getDate()+Number(btn.dataset.dateOffset));
      els.date.value=dateKey(d);
      els.paid.checked=els.date.value<=dateKey(new Date());
    });
  });
  els.date.addEventListener("change",()=>{
    if(els.date.value>dateKey(new Date())) els.paid.checked=false;
  });

  els.form.addEventListener("submit",(event)=>{
    event.preventDefault();
    const amountCents=parseMoneyToCents(els.amount.value);
    const description=els.description.value.trim();
    if(!amountCents){ alert("Informe um valor válido, por exemplo 42,90."); els.amount.focus(); return; }
    if(!description){ alert("Informe a descrição do gasto."); els.description.focus(); return; }
    if(!els.date.value){ alert("Informe a data."); els.date.focus(); return; }
    const data={
      description,amountCents,category:els.category.value,paymentMethod:els.payment.value,
      date:els.date.value,paid:els.date.value>dateKey(new Date()) ? false : els.paid.checked
    };
    if(els.expenseId.value){
      const e=state.expenses.find(x=>x.id===els.expenseId.value);
      if(e) Object.assign(e,data);
      showToast("Gasto atualizado ✅");
    }else{
      state.expenses.push({id:uid(),...data});
      showToast(data.paid ? "Gasto lançado ✅" : "Lançado como a pagar ⏳");
    }
    currentMonth=data.date.slice(0,7);
    saveState(); closeDialog(); render();
  });

  els.deleteBtn.addEventListener("click",()=>{
    const id=els.expenseId.value;
    if(!id || !confirm("Apagar este lançamento?")) return;
    state.expenses=state.expenses.filter(e=>e.id!==id);
    saveState(); closeDialog(); render(); showToast("Lançamento apagado 🗑️");
  });

  $("budgetForm").addEventListener("submit",(event)=>{
    event.preventDefault();
    const cat=els.budgetCategory.value;
    const cents=parseMoneyToCents(els.budgetAmount.value);
    if(els.budgetAmount.value.trim() && !cents){ alert("Informe um limite válido, por exemplo 800,00."); return; }
    if(cents) state.budgets[cat]=cents; else delete state.budgets[cat];
    els.budgetAmount.value="";
    saveState(); render(); showToast(cents ? "Orçamento definido 🎯" : "Orçamento removido");
  });

  $("exportCsvBtn").addEventListener("click",exportCsv);
  $("exportJsonBtn").addEventListener("click",exportJson);
  $("importJsonInput").addEventListener("change",(event)=>{
    const file=event.target.files[0];
    if(file) importJson(file);
    event.target.value="";
  });
  $("sampleBtn").addEventListener("click",loadSample);
  $("sampleBtn2").addEventListener("click",loadSample);
  $("clearAllBtn").addEventListener("click",()=>{
    if(!confirm("Apagar TODOS os lançamentos e orçamentos deste navegador? Essa ação não tem desfazer.")) return;
    state.expenses=[]; state.budgets={}; activeCategory=""; els.searchInput.value="";
    saveState(); render(); showToast("Tudo apagado. Começando do zero 🌱");
  });

  render();
}

document.addEventListener("DOMContentLoaded",init);
