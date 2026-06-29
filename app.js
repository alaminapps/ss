/* Firebase Imports */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, deleteDoc, doc, updateDoc, writeBatch, increment, enableIndexedDbPersistence, query, where, runTransaction } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyAK_92W9YN7O0CNmtWjhwLH-awY2NCpVjg",
    authDomain: "my-grocery-inventory.firebaseapp.com",
    projectId: "my-grocery-inventory",
    storageBucket: "my-grocery-inventory.firebasestorage.app",
    messagingSenderId: "704347918168",
    appId: "1:704347918168:web:fe060596fcc0ccda061f2d",
    measurementId: "G-WVPG2J95Y4"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// OFFLINE PERSISTENCE
enableIndexedDbPersistence(db).catch((err) => {
    console.log("Offline support error: ", err.message);
});

// SECURITY: Sanitize User Inputs
const sanitizeHTML = (str) => {
    if (!str) return '';
    return String(str).replace(/[&<>'"]/g, 
        tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
};

// UTILITY: Floating Point Math Fix (Better Precision)
const roundNum = (num) => Math.round((parseFloat(num) || 0) * 100) / 100;
const toPaisa = (num) => Math.round((parseFloat(num) || 0) * 100);
const toTaka = (paisa) => (paisa / 100);

// UTILITY: Capitalize First Letter
const capitalize = (str) => {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
};

let allProducts = []; 
let cart = []; 
let currentSeller = "অ্যাডমিন";

// TAB LOGIC
const tabs = ['pos', 'inventory', 'reports'];
tabs.forEach(tab => {
    document.getElementById(`tab-${tab}-btn`).addEventListener('click', function() {
        tabs.forEach(t => {
            document.getElementById(`tab-${t}-btn`).classList.remove('active');
            document.getElementById(`${t}-view`).classList.add('hidden');
        });
        this.classList.add('active');
        document.getElementById(`${tab}-view`).classList.remove('hidden');
        
        if(tab === 'pos') { renderPOSGrid(allProducts); document.getElementById('posSearch').focus(); }
        if(tab === 'reports') document.getElementById('generateReportBtn').click(); 
    });
});

// DataTables Columns Adjust on Tab Switch
document.getElementById('showSalesBtn').addEventListener('click', function() {
    this.classList.add('active'); document.getElementById('showPurchaseBtn').classList.remove('active');
    document.getElementById('sales-table-container').classList.remove('hidden'); document.getElementById('purchase-table-container').classList.add('hidden');
    if ($.fn.DataTable.isDataTable('#salesDataTable')) { $('#salesDataTable').DataTable().columns.adjust(); }
});

document.getElementById('showPurchaseBtn').addEventListener('click', function() {
    this.classList.add('active'); document.getElementById('showSalesBtn').classList.remove('active');
    document.getElementById('purchase-table-container').classList.remove('hidden'); document.getElementById('sales-table-container').classList.add('hidden');
    if ($.fn.DataTable.isDataTable('#purchaseDataTable')) { $('#purchaseDataTable').DataTable().columns.adjust(); }
});

// AUTH & SELLER TRACKING
onAuthStateChanged(auth, (user) => {
    if (user) {
        document.getElementById('login-section').classList.add('hidden');
        document.getElementById('dashboard-section').classList.remove('hidden');
        currentSeller = user.displayName || user.email.split('@')[0];
        document.getElementById('displaySellerName').innerText = capitalize(currentSeller); 
        loadDataAndInit();
    } else {
        document.getElementById('dashboard-section').classList.add('hidden');
        document.getElementById('login-section').classList.remove('hidden');
    }
});

document.getElementById('emailLoginBtn').addEventListener('click', () => {
    signInWithEmailAndPassword(auth, document.getElementById('email').value, document.getElementById('password').value)
    .catch(() => Swal.fire('ত্রুটি', 'সঠিক ইমেইল ও পাসওয়ার্ড দিন।', 'error'));
});
document.getElementById('logoutBtn').addEventListener('click', () => signOut(auth));

// KEYBOARD SHORTCUTS
document.addEventListener('keydown', (e) => {
    if(document.getElementById('dashboard-section').classList.contains('hidden') || document.getElementById('pos-view').classList.contains('hidden')) return;
    
    if(e.key === 'F2') {
        e.preventDefault();
        document.getElementById('posSearch').focus();
    }
    if(e.key === 'Enter' && e.ctrlKey) {
        e.preventDefault();
        document.getElementById('checkoutBtn').click();
    }
});

// INIT DATA
async function loadDataAndInit() {
    const querySnapshot = await getDocs(collection(db, "products"));
    allProducts = []; let totalStockValuePaisa = 0; let lowStockCount = 0;
    
    if ($.fn.DataTable.isDataTable('#invDataTable')) { $('#invDataTable').DataTable().clear().destroy(); }

    const tableBody = document.getElementById('inventoryTable'); 
    let tableHtml = ''; 

    querySnapshot.forEach((docSnap) => {
        const p = { id: docSnap.id, ...docSnap.data() };
        p.buyPrice = roundNum(p.buyPrice); 
        p.sellPrice = roundNum(p.sellPrice); 
        p.quantity = roundNum(p.quantity);
        p.alertLimit = parseFloat(p.alertLimit) || 5; 
        
        allProducts.push(p); 
        
        const currentInvestmentPaisa = p.quantity > 0 ? toPaisa(p.quantity * p.buyPrice) : 0;
        totalStockValuePaisa += currentInvestmentPaisa;
        if(p.quantity <= p.alertLimit) lowStockCount++;

        tableHtml += `
            <tr>
                <td><strong>${sanitizeHTML(p.name)}</strong></td>
                <td style="color: ${p.quantity > 0 ? 'green' : 'red'}; font-weight:bold;">${p.quantity.toFixed(2)} ${p.unit}</td>
                <td class="text-right">৳ ${p.buyPrice.toFixed(2)}</td>
                <td class="text-right" style="color: #e67e22; font-weight:bold;">৳ ${toTaka(currentInvestmentPaisa).toLocaleString('en-IN', {minimumFractionDigits: 2})}</td>
                <td class="text-right" style="color: purple; font-weight:bold;">৳ ${p.sellPrice.toFixed(2)}</td>
                <td class="action-btns text-center">
                    <button class="btn-add-stock" title="স্টক যোগ করুন" data-id="${p.id}"><i class="fa-solid fa-plus"></i></button>
                    <button class="btn-edit" title="এডিট করুন" data-id="${p.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-delete" title="ডিলিট করুন" data-id="${p.id}"><i class="fa-solid fa-trash"></i></button>
                </td>
                <td style="display:none;">${p.alertLimit}</td>
                <td style="display:none;">${p.quantity}</td>
            </tr>
        `;
    });
    
    tableBody.innerHTML = tableHtml;

    $('#invDataTable').DataTable({
        "pageLength": 10, "order": [],
        "language": { "search": "খুঁজুন:", "lengthMenu": " _MENU_ রেকর্ড/পেজ", "info": "_START_ - _END_ (_TOTAL_)", "paginate": { "previous": "আগের", "next": "পরের" } }
    });
    
    document.getElementById('statInvestment').innerText = toTaka(totalStockValuePaisa).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    document.getElementById('statLowStock').innerText = lowStockCount;
    renderPOSGrid(allProducts); loadOverallStats();
}

// POS LOGIC
function renderPOSGrid(products) {
    let gridHtml = ''; 
    products.forEach(p => {
        const isOut = p.quantity <= 0;
        const safeName = sanitizeHTML(p.name);
        gridHtml += `
            <div class="product-card ${isOut ? 'out-of-stock' : ''}" data-id="${p.id}">
                <h4>${safeName}</h4>
                <p>স্টক: ${p.quantity.toFixed(2)} ${p.unit}</p>
                <div class="price">৳ ${p.sellPrice}</div>
            </div>
        `;
    });
    document.getElementById('productGrid').innerHTML = gridHtml;
}

document.getElementById('productGrid').addEventListener('click', (e) => {
    const card = e.target.closest('.product-card:not(.out-of-stock)');
    if (card) {
        const id = card.dataset.id;
        const product = allProducts.find(p => p.id === id);
        if (product) addToCart(product);
    }
});

let searchTimeout;
document.getElementById('posSearch').addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        renderPOSGrid(allProducts.filter(p => p.name.toLowerCase().includes(e.target.value.toLowerCase())));
    }, 300);
});

function addToCart(p) {
    const existing = cart.find(i => i.id === p.id);
    if (existing) {
        if (existing.cartQty + 1 > p.quantity) return Swal.fire('সতর্কতা', 'স্টকে পর্যাপ্ত মাল নেই!', 'warning').then(() => document.getElementById('posSearch').focus());
        existing.cartQty += 1;
    } else cart.push({ ...p, cartQty: 1, customSellPrice: p.sellPrice });
    renderCart();
}

function updateCartItem(id, field, val) {
    const item = cart.find(i => i.id === id); if(!item) return;
    let parsedVal = parseFloat(val);
    if (isNaN(parsedVal)) parsedVal = (field === 'qty') ? 1 : item.sellPrice; 
    
    if (field === 'qty') item.cartQty = parsedVal > item.quantity ? item.quantity : (parsedVal <= 0 ? 0.01 : parsedVal);
    else if (field === 'price') item.customSellPrice = roundNum(parsedVal);
    renderCart();
}

function removeFromCart(id) { 
    cart = cart.filter(i => i.id !== id); 
    renderCart(); 
    document.getElementById('posSearch').focus();
}

document.getElementById('cartBody').addEventListener('change', (e) => {
    if (e.target.classList.contains('cart-qty-input')) updateCartItem(e.target.dataset.id, 'qty', e.target.value);
    if (e.target.classList.contains('cart-price-input')) updateCartItem(e.target.dataset.id, 'price', e.target.value);
});

document.getElementById('cartBody').addEventListener('click', (e) => {
    const btnRemove = e.target.closest('.btn-remove');
    const btnPlus = e.target.closest('.plus-btn');
    const btnMinus = e.target.closest('.minus-btn');

    if (btnRemove) removeFromCart(btnRemove.dataset.id);
    if (btnPlus) {
        const id = btnPlus.dataset.id;
        const item = cart.find(i => i.id === id);
        if(item) updateCartItem(id, 'qty', item.cartQty + 1);
    }
    if (btnMinus) {
        const id = btnMinus.dataset.id;
        const item = cart.find(i => i.id === id);
        if(item) updateCartItem(id, 'qty', item.cartQty - 1);
    }
});

document.getElementById('clearCartBtn').addEventListener('click', () => {
    if(cart.length === 0) return;
    Swal.fire({
        title: 'কার্ট ক্লিয়ার করবেন?', text: "কার্টের সব মাল মুছে যাবে!", icon: 'warning',
        showCancelButton: true, confirmButtonColor: '#e74c3c', cancelButtonColor: '#95a5a6', confirmButtonText: 'হ্যাঁ, ক্লিয়ার করুন', cancelButtonText: 'বাতিল'
    }).then((result) => {
        if (result.isConfirmed) {
            cart = []; renderCart(); document.getElementById('posSearch').focus();
        }
    });
});

function renderCart() {
    const tbody = document.getElementById('cartBody'); 
    let html = ''; let totalPaisa = 0; 
    
    cart.forEach(item => {
        const itemTotalPaisa = toPaisa(item.cartQty * item.customSellPrice);
        totalPaisa += itemTotalPaisa;
        const safeName = sanitizeHTML(item.name);
        html += `
            <tr>
                <td><strong>${safeName}</strong><br><small style="color:#7f8fa6; font-weight:500;">${item.unit}</small></td>
                <td class="text-center">
                    <input type="number" step="any" min="0" value="${item.customSellPrice}" class="cart-price-input" data-id="${item.id}">
                </td>
                <td class="text-center">
                    <div class="qty-wrapper">
                        <button class="qty-btn minus-btn" data-id="${item.id}"><i class="fa-solid fa-minus" style="font-size:10px;"></i></button>
                        <input type="number" step="any" min="0.01" value="${item.cartQty}" class="cart-qty-input" data-id="${item.id}">
                        <button class="qty-btn plus-btn" data-id="${item.id}"><i class="fa-solid fa-plus" style="font-size:10px;"></i></button>
                    </div>
                </td>
                <td class="text-right" style="color:var(--primary); font-weight:bold; font-size:16px;">${toTaka(itemTotalPaisa).toFixed(2)}</td>
                <td class="text-center"><button class="btn-remove" data-id="${item.id}" title="মুছে ফেলুন"><i class="fa-solid fa-trash"></i></button></td>
            </tr>
        `;
    });
    
    tbody.innerHTML = html;
    document.getElementById('cartTotalVal').innerText = toTaka(totalPaisa).toLocaleString('en-IN', {minimumFractionDigits: 2});
}

// SECURE CHECKOUT WITH TRANSACTION
document.getElementById('checkoutBtn').addEventListener('click', async () => {
    if(cart.length === 0) return Swal.fire('কার্ট খালি', 'আগে কার্টে মাল যুক্ত করুন', 'warning').then(()=> document.getElementById('posSearch').focus());
    const totalToPayPaisa = cart.reduce((sum, item) => sum + toPaisa(item.cartQty * item.customSellPrice), 0);
    const totalToPay = toTaka(totalToPayPaisa);
    
    const swalHtml = `
        <div style="text-align:left; font-family:'Hind Siliguri', sans-serif;">
            <h3 style="color:var(--dark); text-align:center; margin-top:0;">উপ-মোট: ৳ ${totalToPay.toFixed(2)}</h3>
            
            <div style="background:#f8f9fa; padding:15px; border-radius:8px; border:1px solid #ddd; margin-top:15px;">
                <label style="font-weight:bold; font-size:14px; display:block; margin-bottom:5px;">ছাড় (Discount) ৳:</label>
                <input type="number" id="swalDiscount" class="swal2-input" placeholder="0" min="0" style="margin:0; width:100%; box-sizing:border-box;">
                
                <h3 style="color:var(--success); text-align:center; border-top:2px dashed #ccc; padding-top:15px; margin-top:15px; font-size:22px;">
                    চুড়ান্ত বিল: ৳ <span id="swalGrandTotal">${totalToPay.toFixed(2)}</span>
                </h3>
            </div>

            <label style="font-weight:bold; font-size:14px; display:block; margin-top:15px;">পেমেন্ট মেথড:</label>
            <div class="pay-method-group">
                <label class="pay-method-label"><input type="radio" name="payMethod" value="Cash" checked> 💵 ক্যাশ</label>
                <label class="pay-method-label"><input type="radio" name="payMethod" value="bKash"> 🦅 বিকাশ</label>
                <label class="pay-method-label"><input type="radio" name="payMethod" value="Nagad"> 🟠 নগদ</label>
                <label class="pay-method-label"><input type="radio" name="payMethod" value="Rocket"> 🚀 রকেট</label>
            </div>

            <div style="margin-top:15px; background:#eef2f5; padding:15px; border-radius:8px; border:1px solid #c8d6e5;">
                <label style="font-weight:bold; font-size:14px; display:block; margin-bottom:5px;">কাস্টমার দিয়েছে (৳):</label>
                <input type="number" id="swalGiven" class="swal2-input" placeholder="কাস্টমার কত টাকা দিয়েছে?" min="0" style="margin:0; width:100%; box-sizing:border-box;">
                <p style="margin:10px 0 0 0; font-weight:bold; font-size:18px; color:var(--danger); text-align:center;">
                    ফেরত (Change): ৳ <span id="swalChange">0.00</span>
                </p>
            </div>
        </div>
    `;

    const confirmResult = await Swal.fire({
        title: 'বিল পেমেন্ট কনফার্মেশন', html: swalHtml, showCancelButton: true, confirmButtonColor: '#27ae60',
        confirmButtonText: '<i class="fa-solid fa-check-circle"></i> বিল সেভ করুন', cancelButtonText: 'বাতিল', width: '450px',
        didOpen: () => {
            const discountInput = document.getElementById('swalDiscount'); const givenInput = document.getElementById('swalGiven');
            const grandTotalEl = document.getElementById('swalGrandTotal'); const changeEl = document.getElementById('swalChange');

            const updateCalc = () => {
                const discount = parseFloat(discountInput.value) || 0;
                const grandTotal = totalToPay - discount;
                grandTotalEl.innerText = grandTotal > 0 ? grandTotal.toFixed(2) : "0.00";
                const given = parseFloat(givenInput.value) || 0; const change = given - grandTotal;
                changeEl.innerText = change > 0 ? change.toFixed(2) : "0.00";
            };
            discountInput.addEventListener('input', updateCalc); givenInput.addEventListener('input', updateCalc);
        },
        preConfirm: () => {
            const discount = parseFloat(document.getElementById('swalDiscount').value) || 0;
            const method = document.querySelector('input[name="payMethod"]:checked').value;
            if(discount > totalToPay) { Swal.showValidationMessage('ছাড়ের পরিমাণ মোট বিলের চেয়ে বেশি হতে পারবে না!'); return false; }
            return { discount, method, grandTotal: totalToPay - discount };
        }
    });

    if (confirmResult.isConfirmed) {
        const checkoutData = confirmResult.value;
        Swal.fire({ title: 'প্রসেস হচ্ছে...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        
        try {
            const now = new Date(); const nowStr = now.toLocaleString('en-GB'); const timestamp = now.getTime();
            const invoiceId = 'INV-' + timestamp.toString().slice(-6);
            
            let printHtml = ''; 
            let shareMessage = `*আমার মুদি দোকান*\nমেমো নং: ${invoiceId}\nতারিখ: ${nowStr}\nবিক্রেতা: ${capitalize(currentSeller)}\n\n*মালের বিবরণ:*\n`;

            await runTransaction(db, async (transaction) => {
                const productRefs = cart.map(item => doc(db, "products", item.id));
                const productDocs = await Promise.all(productRefs.map(ref => transaction.get(ref)));
                
                let outOfStockErrors = [];
                productDocs.forEach((pDoc, index) => {
                    if (pDoc.data().quantity < cart[index].cartQty) outOfStockErrors.push(cart[index].name);
                });

                if (outOfStockErrors.length > 0) throw new Error(`দুঃখিত, স্টকে মাল নেই: ${outOfStockErrors.join(', ')}`);

                productDocs.forEach((pDoc, index) => {
                    const item = cart[index];
                    const cartQty = roundNum(item.cartQty);
                    
                    transaction.update(pDoc.ref, { quantity: increment(-cartQty) });
                    
                    const tSalesPaisa = toPaisa(cartQty * item.customSellPrice);
                    const itemWeight = tSalesPaisa / totalToPayPaisa;
                    const itemDiscountPaisa = toPaisa(checkoutData.discount * itemWeight);
                    const finalSalesValPaisa = tSalesPaisa - itemDiscountPaisa;
                    const profitPaisa = finalSalesValPaisa - toPaisa(cartQty * item.buyPrice);
                    
                    const logRef = doc(collection(db, "sales_logs"));
                    transaction.set(logRef, {
                        date: nowStr, productName: sanitizeHTML(item.name), sellQty: cartQty, unit: item.unit, 
                        actualSellRate: item.customSellPrice, totalPrice: toTaka(finalSalesValPaisa), 
                        profit: toTaka(profitPaisa), timestamp: timestamp, sellerName: currentSeller, paymentMethod: checkoutData.method
                    });
                    
                    printHtml += `<tr>
                        <td>${sanitizeHTML(item.name)}</td><td style="text-align: center;">${item.customSellPrice}</td>
                        <td style="text-align: center;">${cartQty} ${item.unit}</td><td style="text-align: right;">${toTaka(tSalesPaisa).toFixed(2)}</td>
                    </tr>`;
                    shareMessage += `- ${sanitizeHTML(item.name)}: ${cartQty} ${item.unit} = ৳ ${toTaka(tSalesPaisa).toFixed(2)}\n`;
                });
            });

            document.getElementById('printDate').innerText = nowStr;
            document.getElementById('printInvoiceId').innerText = invoiceId;
            document.getElementById('printSeller').innerText = capitalize(currentSeller);
            document.getElementById('printCartBody').innerHTML = printHtml;
            
            document.getElementById('printSubTotal').innerText = totalToPay.toFixed(2);
            document.getElementById('printDiscount').innerText = checkoutData.discount.toFixed(2);
            document.getElementById('printDiscountRow').style.display = checkoutData.discount > 0 ? 'block' : 'none';
            document.getElementById('printTotal').innerText = checkoutData.grandTotal.toFixed(2);
            
            const methodNames = { 'Cash': 'ক্যাশ', 'bKash': 'বিকাশ', 'Nagad': 'নগদ', 'Rocket': 'রকেট' };
            document.getElementById('printPayMethod').innerText = methodNames[checkoutData.method];

            shareMessage += `\nউপ-মোট: ৳ ${totalToPay.toFixed(2)}`;
            if(checkoutData.discount > 0) shareMessage += `\nছাড়: ৳ ${checkoutData.discount.toFixed(2)}`;
            shareMessage += `\n*সর্বমোট বিল: ৳ ${checkoutData.grandTotal.toFixed(2)}*\nপেমেন্ট: ${methodNames[checkoutData.method]}\n\nধন্যবাদ! আবার আসবেন।`;
            
            Swal.close();
            
            const actionResult = await Swal.fire({
                title: 'বিল সম্পন্ন!', icon: 'success', showDenyButton: true, showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-print"></i> প্রিন্ট মেমো', denyButtonText: '<i class="fa-solid fa-share-nodes"></i> শেয়ার / SMS', cancelButtonText: 'নতুন বিল', confirmButtonColor: '#2b2d42', denyButtonColor: '#27ae60'
            });

            if (actionResult.isConfirmed) { 
                document.body.classList.add('print-receipt'); 
                setTimeout(() => {
                    window.print();
                    const cleanPrint = () => {
                        document.body.classList.remove('print-receipt');
                        document.getElementById('posSearch').focus();
                        window.removeEventListener('focus', cleanPrint);
                        window.removeEventListener('afterprint', cleanPrint);
                    };
                    window.addEventListener('afterprint', cleanPrint);
                    setTimeout(() => window.addEventListener('focus', cleanPrint), 2000);
                }, 800);
            } 
            else if (actionResult.isDenied) {
                if (navigator.share) navigator.share({ title: 'ক্যাশ মেমো', text: shareMessage }).catch(e => console.log(e));
                else window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage)}`, '_blank');
                document.getElementById('posSearch').focus();
            } else { document.getElementById('posSearch').focus(); }
            
            cart = []; renderCart(); document.getElementById('posSearch').value = ''; loadDataAndInit();
        } catch (error) { 
            Swal.fire('ত্রুটি!', error.message || 'বিল করতে সমস্যা হয়েছে।', 'error'); 
        }
    } else { document.getElementById('posSearch').focus(); }
});

// INVENTORY OPERATIONS
document.getElementById('addBtn').addEventListener('click', async () => {
    const n = document.getElementById('productName').value;
    const q = parseFloat(document.getElementById('productQty').value);
    const u = document.getElementById('productUnit').value;
    const b = roundNum(document.getElementById('productBuyPrice').value);
    const s = roundNum(document.getElementById('productSellPrice').value);
    const limit = parseFloat(document.getElementById('productAlertLimit').value) || 5; 
    
    if(n && !isNaN(q) && !isNaN(b) && !isNaN(s) && q > 0) {
        Swal.fire({ title: 'সেভ হচ্ছে...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        await addDoc(collection(db, "products"), { name: n, quantity: q, unit: u, buyPrice: b, sellPrice: s, alertLimit: limit });
        
        await addDoc(collection(db, "purchase_logs"), {
            date: new Date().toLocaleString('en-GB'), productName: n, addedQty: q, unit: u, buyPrice: b, totalCost: roundNum(q * b), timestamp: Date.now(),
            addedBy: currentSeller 
        });
        document.querySelectorAll('.form-group input').forEach(el => el.value = '');
        Swal.fire({toast:true, position:'top-end', icon:'success', title:'যুক্ত হয়েছে', showConfirmButton:false, timer:1500});
        loadDataAndInit(); 
    } else Swal.fire('সতর্কতা', 'সবগুলো তথ্য সঠিকভাবে পূরণ করুন।', 'warning');
});

document.getElementById('inventory-view').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !btn.dataset.id) return;
    const id = btn.dataset.id;
    if (btn.classList.contains('btn-add-stock')) addStock(id);
    else if (btn.classList.contains('btn-edit')) editProduct(id);
    else if (btn.classList.contains('btn-delete')) deleteProduct(id);
});

async function addStock(id) {
    const p = allProducts.find(i => i.id === id);
    const htmlContent = `
        <div class="swal-stock-info"><p><strong>বর্তমান স্টক:</strong> ${p.quantity} ${p.unit}</p><p><strong>বর্তমান কেনা দাম:</strong> ৳ ${p.buyPrice}</p></div>
        <input id="sq" type="number" step="any" min="0.01" class="swal2-input" placeholder="নতুন পরিমাণ (${p.unit})">
        <input id="sb" type="number" step="any" min="0" class="swal2-input" placeholder="নতুন কেনা দাম" value="${p.buyPrice}">
        <input id="ss" type="number" step="any" min="0" class="swal2-input" placeholder="নতুন বিক্রি দাম" value="${p.sellPrice}">
    `;
    const { value: v } = await Swal.fire({ title: 'স্টক আপডেট', html: htmlContent, showCancelButton: true, confirmButtonText: 'সেভ করুন',
        preConfirm: () => { const qty = document.getElementById('sq').value; if(!qty || qty<=0) { Swal.showValidationMessage('সঠিক পরিমাণ দিন'); return false; } return [qty, document.getElementById('sb').value, document.getElementById('ss').value]; }
    });

    if(v && v[0]) {
        const addedQty = parseFloat(v[0]); 
        const newBuyPrice = roundNum(v[1]) || p.buyPrice; 
        const newSellPrice = roundNum(v[2]) || p.sellPrice;
        
        if(addedQty > 0) {
            Swal.fire({ title: 'আপডেট হচ্ছে...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            const finalQty = roundNum(p.quantity + addedQty); let avgBuyPrice = 0;
            
            if(finalQty > 0) { 
                if (p.quantity < 0) avgBuyPrice = newBuyPrice; 
                else avgBuyPrice = roundNum(((p.quantity * p.buyPrice) + (addedQty * newBuyPrice)) / finalQty); 
            }
            
            await updateDoc(doc(db, "products", id), { quantity: finalQty, buyPrice: avgBuyPrice, sellPrice: newSellPrice });
            
            await addDoc(collection(db, "purchase_logs"), { 
                date: new Date().toLocaleString('en-GB'), productName: p.name, addedQty: addedQty, unit: p.unit, buyPrice: newBuyPrice, totalCost: roundNum(addedQty * newBuyPrice), timestamp: Date.now(),
                addedBy: currentSeller
            });
            Swal.fire({toast:true, position:'top-end', icon:'success', title:'স্টক আপডেট হয়েছে', showConfirmButton:false, timer:1500}); loadDataAndInit();
        }
    }
}

async function editProduct(id) {
    const p = allProducts.find(i => i.id === id);
    const htmlContent = `
        <input id="en" class="swal2-input" placeholder="মালের নাম" value="${sanitizeHTML(p.name)}">
        <select id="eu" class="swal2-input"><option value="কেজি" ${p.unit==='কেজি'?'selected':''}>কেজি</option><option value="পিস" ${p.unit==='পিস'?'selected':''}>পিস</option><option value="প্যাকেট" ${p.unit==='প্যাকেট'?'selected':''}>প্যাকেট</option><option value="লিটার" ${p.unit==='লিটার'?'selected':''}>লিটার</option><option value="বস্তা" ${p.unit==='বস্তা'?'selected':''}>বস্তা</option></select>
        <input id="eb" type="number" step="any" min="0" class="swal2-input" placeholder="কেনা দাম" value="${p.buyPrice}">
        <input id="es" type="number" step="any" min="0" class="swal2-input" placeholder="বিক্রি দাম" value="${p.sellPrice}">
        <input id="elimit" type="number" step="any" min="0" class="swal2-input" placeholder="অ্যালার্ট লিমিট" value="${p.alertLimit}">
    `;
    const { value: v } = await Swal.fire({ title: 'এডিট করুন', html: htmlContent, showCancelButton: true, confirmButtonText: 'আপডেট',
        preConfirm: () => { const name = document.getElementById('en').value; if(!name) { Swal.showValidationMessage('নাম খালি রাখা যাবে না'); return false; } return [name, document.getElementById('eu').value, document.getElementById('eb').value, document.getElementById('es').value, document.getElementById('elimit').value]; }
    });

    if (v) {
        Swal.fire({ title: 'আপডেট হচ্ছে...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        await updateDoc(doc(db, "products", id), { name: v[0], unit: v[1], buyPrice: roundNum(v[2]), sellPrice: roundNum(v[3]), alertLimit: parseFloat(v[4])||5 });
        Swal.fire({toast:true, position:'top-end', icon:'success', title:'এডিট সম্পন্ন', showConfirmButton:false, timer:1500}); loadDataAndInit();
    }
}

async function deleteProduct(id) { 
    if((await Swal.fire({title:'ডিলিট করবেন?', icon:'warning', showCancelButton:true, confirmButtonColor:'#d33'})).isConfirmed) { 
        await deleteDoc(doc(db, "products", id)); loadDataAndInit(); 
    } 
}

async function loadOverallStats() {
    const querySnapshot = await getDocs(collection(db, "sales_logs")); let totalSalesPaisa = 0; let totalProfitPaisa = 0;
    querySnapshot.forEach(d => { totalSalesPaisa += toPaisa(d.data().totalPrice); totalProfitPaisa += toPaisa(d.data().profit); });
    document.getElementById('statSales').innerText = toTaka(totalSalesPaisa).toLocaleString('en-IN', { minimumFractionDigits: 2 }); 
    document.getElementById('statProfit').innerText = toTaka(totalProfitPaisa).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

// EXCEL EXPORT & DATE RANGE REPORTS WITH FILTER
document.getElementById('generateReportBtn').addEventListener('click', async () => {
    const start = document.getElementById('reportStartDate').value; 
    const end = document.getElementById('reportEndDate').value;
    const selectedSalesman = document.getElementById('salesmanFilter').value;

    let sLogs = []; let pLogs = [];
    
    Swal.fire({ title: 'ডেটা লোড হচ্ছে...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    try {
        let salesQuery = collection(db, "sales_logs");
        let purchaseQuery = collection(db, "purchase_logs");

        if (start && end) {
            const startTimestamp = new Date(start + "T00:00:00").getTime(); 
            const endTimestamp = new Date(end + "T23:59:59").getTime();
            salesQuery = query(salesQuery, where("timestamp", ">=", startTimestamp), where("timestamp", "<=", endTimestamp));
            purchaseQuery = query(purchaseQuery, where("timestamp", ">=", startTimestamp), where("timestamp", "<=", endTimestamp));
            document.getElementById('docDateRange').innerText = `${start} থেকে ${end}`;
        } else {
            document.getElementById('docDateRange').innerText = "সম্পূর্ণ সময়কাল";
        }

        const sSnap = await getDocs(salesQuery);
        sSnap.forEach(d => sLogs.push(d.data())); 
        sLogs.sort((a, b) => b.timestamp - a.timestamp);
        
        const pSnap = await getDocs(purchaseQuery);
        pSnap.forEach(d => pLogs.push(d.data())); 
        pLogs.sort((a, b) => b.timestamp - a.timestamp);

        const uniqueSalesmen = [...new Set(sLogs.map(l => capitalize(l.sellerName || 'অ্যাডমিন')))];
        const selectEl = document.getElementById('salesmanFilter');
        if (selectEl.options.length === 1) {
            uniqueSalesmen.forEach(name => {
                let opt = document.createElement('option');
                opt.value = name; opt.innerText = name;
                selectEl.appendChild(opt);
            });
        }

        if (selectedSalesman !== 'All') {
            sLogs = sLogs.filter(l => capitalize(l.sellerName || 'অ্যাডমিন') === selectedSalesman);
        }
        
        renderReports(sLogs, pLogs);
        Swal.close();
    } catch(e) {
        Swal.fire('ত্রুটি!', 'রিপোর্ট জেনারেট করতে সমস্যা হয়েছে।', 'error');
    }
});

function renderReports(salesLogs, purchaseLogs) {
    let tSalesPaisa = 0; let tProfitPaisa = 0; let tPurchasePaisa = 0;
    let salesmanData = {};
    const methodNames = { 'Cash': 'ক্যাশ', 'bKash': 'বিকাশ', 'Nagad': 'নগদ', 'Rocket': 'রকেট' };

    if ($.fn.DataTable.isDataTable('#salesDataTable')) $('#salesDataTable').DataTable().clear().destroy();
    if ($.fn.DataTable.isDataTable('#purchaseDataTable')) $('#purchaseDataTable').DataTable().clear().destroy();
    
    let sHtml = ''; let dSalesHtml = '';
    salesLogs.forEach(l => {
        const pricePaisa = toPaisa(l.totalPrice);
        tSalesPaisa += pricePaisa; 
        tProfitPaisa += toPaisa(l.profit);
        
        const seller = capitalize(l.sellerName || 'অ্যাডমিন');
        const method = methodNames[l.paymentMethod] || 'ক্যাশ';
        
        if(!salesmanData[seller]) salesmanData[seller] = 0;
        salesmanData[seller] += pricePaisa;
        
        let rowHtml = `<tr><td>${l.date}</td><td>${sanitizeHTML(l.productName)}</td><td>${l.sellQty} ${l.unit}</td><td class="text-right">${parseFloat(l.actualSellRate).toFixed(2)}</td><td class="text-right">${(l.totalPrice || 0).toFixed(2)}</td><td class="text-right">${(l.profit||0).toFixed(2)}</td><td>${method}</td><td>${seller}</td></tr>`;
        sHtml += rowHtml; dSalesHtml += rowHtml; 
    });
    document.getElementById('repSalesTable').innerHTML = sHtml; 
    document.getElementById('docSalesBody').innerHTML = dSalesHtml;

    let salesmanHtml = '';
    for(let s in salesmanData) {
        salesmanHtml += `<div class="salesman-card">${s}: <span style="color:var(--success);">৳ ${toTaka(salesmanData[s]).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>`;
    }
    if(Object.keys(salesmanData).length === 0) salesmanHtml = '<p style="color:#888;">কোনো সেলস ডেটা নেই</p>';
    document.getElementById('salesmanGrid').innerHTML = salesmanHtml;

    let pHtml = ''; let dPurchaseHtml = '';
    purchaseLogs.forEach(l => {
        tPurchasePaisa += toPaisa(l.totalCost);
        const addedBy = capitalize(l.addedBy || 'অ্যাডমিন');

        let rowHtml = `<tr><td>${l.date}</td><td>${sanitizeHTML(l.productName)}</td><td>${l.addedQty} ${l.unit}</td><td class="text-right">${parseFloat(l.buyPrice).toFixed(2)}</td><td class="text-right">${(l.totalCost || 0).toFixed(2)}</td><td>${addedBy}</td></tr>`;
        pHtml += rowHtml; dPurchaseHtml += rowHtml; 
    });
    document.getElementById('repPurchaseTable').innerHTML = pHtml; 
    document.getElementById('docPurchaseBody').innerHTML = dPurchaseHtml;

    $('#salesDataTable').DataTable({
        "pageLength": 15, "order": [], dom: 'Bfrtip', buttons: ['excelHtml5', 'csvHtml5'],
        "language": { "search": "খুঁজুন:", "info": "_START_ - _END_ (_TOTAL_)", "paginate": { "previous": "আগের", "next": "পরের" } }
    });
    $('#purchaseDataTable').DataTable({
        "pageLength": 15, "order": [], dom: 'Bfrtip', buttons: ['excelHtml5', 'csvHtml5'],
        "language": { "search": "খুঁজুন:", "info": "_START_ - _END_ (_TOTAL_)", "paginate": { "previous": "আগের", "next": "পরের" } }
    });

    document.getElementById('repTotalSales').innerText = toTaka(tSalesPaisa).toLocaleString('en-IN', { minimumFractionDigits: 2 }); 
    document.getElementById('repTotalProfit').innerText = toTaka(tProfitPaisa).toLocaleString('en-IN', { minimumFractionDigits: 2 }); 
    document.getElementById('repTotalPurchase').innerText = toTaka(tPurchasePaisa).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

document.getElementById('printReportBtn').addEventListener('click', () => {
    if (document.getElementById('showSalesBtn').classList.contains('active')) {
        document.getElementById('docSalesSection').classList.remove('hidden-print'); document.getElementById('docPurchaseSection').classList.add('hidden-print'); document.getElementById('printReportTitle').innerText = "বিক্রির রিপোর্ট";
    } else {
        document.getElementById('docSalesSection').classList.add('hidden-print'); document.getElementById('docPurchaseSection').classList.remove('hidden-print'); document.getElementById('printReportTitle').innerText = "স্টক কেনার রিপোর্ট";
    }
    
    document.body.classList.add('print-report'); 
    setTimeout(() => {
        window.print();
        const cleanPrint = () => {
            document.body.classList.remove('print-report');
            window.removeEventListener('focus', cleanPrint);
            window.removeEventListener('afterprint', cleanPrint);
        };
        window.addEventListener('afterprint', cleanPrint);
        setTimeout(() => {
            window.addEventListener('focus', cleanPrint);
        }, 2000);
    }, 800);
});

document.getElementById('alertCardBtn').addEventListener('click', () => {
    $.fn.dataTable.ext.search = [];
    $.fn.dataTable.ext.search.push(function(settings, data, dataIndex) {
        const limit = parseFloat(data[6]); 
        const rawStock = parseFloat(data[7]); 
        return rawStock <= limit;
    });
    
    $('#invDataTable').DataTable().draw();
    
    document.getElementById('resetFilterBtn').classList.remove('hidden');
    Swal.fire({toast:true, position:'top-end', icon:'info', title:'স্টক শেষের দিকের মাল ফিল্টার করা হয়েছে', showConfirmButton:false, timer:2000});
    document.getElementById('invDataTable').scrollIntoView({behavior: 'smooth'});
});

document.getElementById('resetFilterBtn').addEventListener('click', () => {
    $.fn.dataTable.ext.search = []; 
    $('#invDataTable').DataTable().draw(); 
    document.getElementById('resetFilterBtn').classList.add('hidden'); 
});