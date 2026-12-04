/* Admin UI. Authorization and account invariants are enforced again by the server. */
(() => {
  'use strict';
  const el = id => document.getElementById(id), esc = value => GpfSecurity.escape(value);
  let users = [], editing = null, busy = false, request = 0;
  const statusNames = {linked:'ผูก LINE แล้ว', unlinked:'ยังไม่ผูก LINE', relink_required:'ต้องผูก LINE ใหม่'};
  const panel = el('tabUsersContent');
  panel.innerHTML = `
    <div class="au-heading"><div><h4>ผู้ใช้งานและการเชื่อม LINE</h4><p>ตรวจสอบบัญชี สิทธิ์ และสถานะการผูก LINE ในที่เดียว</p></div><button type="button" id="au-refresh">↻ โหลดใหม่</button></div>
    <p id="au-service" class="au-note"></p>
    <div id="au-summary" class="au-summary"></div>
    <div id="au-message" role="status" aria-live="polite"></div>
    <div class="au-toolbar"><label>ค้นหาผู้ใช้<input id="au-search" type="search" placeholder="ชื่อผู้ใช้ หรือชื่อ-นามสกุล"></label><label>สถานะ LINE<select id="au-filter"><option value="all">ทั้งหมด</option><option value="linked">ผูกแล้ว</option><option value="unlinked">ยังไม่ผูก</option><option value="relink_required">ต้องผูกใหม่</option></select></label><button type="button" id="au-add">+ เพิ่มผู้ใช้</button></div>
    <form id="au-form" class="au-form" hidden autocomplete="off"><h4 id="au-form-title">เพิ่มผู้ใช้</h4><div class="au-fields"><label>ชื่อผู้ใช้<input id="au-username" required maxlength="100" pattern="[a-zA-Z0-9][a-zA-Z0-9_.@-]{0,99}" autocomplete="off"></label><label>ชื่อ-นามสกุล<input id="au-name" required maxlength="160"></label><label>รหัสผ่าน<input id="au-password" type="password" minlength="8" maxlength="256" autocomplete="new-password"><small id="au-password-help">อย่างน้อย 8 ตัวอักษร</small></label><label>สิทธิ์<select id="au-role"><option value="user">สมาชิก</option><option value="admin">ผู้ดูแลระบบ</option></select></label></div><div class="au-actions"><button type="submit">บันทึกผู้ใช้</button><button type="button" id="au-cancel">ยกเลิก</button></div></form>
    <p id="au-count" class="au-note"></p><div class="au-table-scroll"><table class="au-table"><thead><tr><th>ผู้ใช้งาน</th><th>สิทธิ์</th><th>สถานะ LINE</th><th>ผูกเมื่อ</th><th>จัดการ</th></tr></thead><tbody id="adminUsersTableBody"></tbody></table></div>
    <p class="au-note">สถานะนี้แสดงการผูกบัญชีในระบบ ไม่ใช่สถานะออนไลน์หรือการเพิ่มเพื่อน LINE OA ผู้ใช้ต้องยืนยันการผูก LINE ด้วยตนเอง</p>`;
  function message(text, error = false) {el('au-message').textContent = text; el('au-message').className = error ? 'au-error' : 'au-success';}
  function setBusy(value) {busy = value; panel.querySelectorAll('button').forEach(b => {b.disabled = value || b.dataset.protected === 'true';});}
  function resetForm() {editing = null; el('au-form').reset(); el('au-form').hidden = true;}
  function render() {
    const query = el('au-search').value.trim().toLowerCase(), filter = el('au-filter').value;
    const rows = users.filter(u => (u.username + ' ' + u.fullName).toLowerCase().includes(query) && (filter === 'all' || u.lineStatus === filter));
    el('au-summary').innerHTML = [['ผู้ใช้ทั้งหมด',users.length],['ผูก LINE แล้ว',users.filter(u=>u.lineStatus==='linked').length],['ยังไม่ผูก',users.filter(u=>u.lineStatus==='unlinked').length],['ต้องผูกใหม่',users.filter(u=>u.lineStatus==='relink_required').length]].map(([label,n])=>`<div><span>${label}</span><strong>${n}</strong></div>`).join('');
    el('au-count').textContent = `แสดง ${rows.length} จาก ${users.length} บัญชี`;
    el('adminUsersTableBody').innerHTML = rows.length ? rows.map(u => {
      const self = u.username.toLowerCase() === String(currentUser).toLowerCase();
      const protectedUser = self || (u.role === 'admin' && users.filter(x=>x.role==='admin').length <= 1);
      const date = u.linkedAt && !isNaN(Date.parse(u.linkedAt)) ? new Date(u.linkedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'}) : '—';
      return `<tr><td><strong>${esc(u.fullName)}</strong><small>${esc(u.username)}${self ? ' · คุณ' : ''}</small></td><td>${u.role === 'admin' ? 'ผู้ดูแลระบบ' : 'สมาชิก'}</td><td><span class="au-badge au-${esc(u.lineStatus)}">${esc(statusNames[u.lineStatus] || 'ไม่ทราบสถานะ')}</span></td><td>${esc(date)}</td><td><div class="au-row-actions"><button data-edit="${esc(u.username)}">แก้ไข</button>${u.lineStatus !== 'unlinked' ? `<button data-unlink="${esc(u.username)}" ${self ? 'disabled data-protected="true" title="ใช้เมนู LINE ส่วนตัว"' : ''}>ยกเลิกผูก LINE</button>` : ''}<button class="au-danger" data-delete="${esc(u.username)}" ${protectedUser ? 'disabled data-protected="true" title="บัญชีตนเองหรือผู้ดูแลคนสุดท้าย"' : ''}>ลบ</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="5" class="au-empty">ไม่พบผู้ใช้งานตามเงื่อนไข</td></tr>';
    setBusy(busy);
  }
  async function load() {
    const seq = ++request, token = sessionToken;
    users = []; resetForm(); render(); setBusy(true); message('กำลังตรวจสอบข้อมูลผู้ใช้และ LINE…'); el('au-service').textContent = '';
    try {
      const result = await callBackend('getAdminUsers');
      if (seq !== request || token !== sessionToken) return;
      if (!result?.success || !Array.isArray(result.users)) throw new Error(result?.message || 'หลังบ้านยังไม่รองรับการตรวจสอบ LINE กรุณาติดต่อผู้ดูแล');
      users = result.users;
      el('au-service').textContent = `LINE Login: ${result.lineEnabled ? 'เปิดใช้งาน' : 'ปิดหรือยังตั้งค่าไม่ครบ'} · การตอบข้อความ LINE: ${result.messagingEnabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน'} (ตามการตั้งค่าระบบ)`;
      render(); message('ตรวจสอบล่าสุด ' + new Date().toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'}));
    } catch (e) {if (seq === request && token === sessionToken) message(e.message,true);}
    finally {if (seq === request) setBusy(false);}
  }
  function edit(user) {
    if (busy) return;
    editing = user || null; el('au-form').reset(); el('au-form').hidden = false;
    el('au-form-title').textContent = user ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้';
    el('au-username').value = user?.username || ''; el('au-username').readOnly = !!user;
    el('au-name').value = user?.fullName || ''; el('au-role').value = user?.role || 'user';
    el('au-password').required = !user;
    el('au-password-help').textContent = user ? 'เว้นว่างเพื่อใช้รหัสผ่านเดิม การเปลี่ยนรหัสผ่านทำให้ต้องผูก LINE ใหม่' : 'อย่างน้อย 8 ตัวอักษร';
    el('au-username').focus();
  }
  async function mutate(action, params) {
    const token = sessionToken, seq = request; setBusy(true);
    try {
      const result = await callBackend(action,params);
      if (token !== sessionToken || seq !== request) return;
      if (!result?.success) throw new Error(result?.message || 'ดำเนินการไม่สำเร็จ');
      await load();
      if (token === sessionToken) message(result.message || 'บันทึกแล้ว');
    } catch(e) {if (token === sessionToken) message(e.message,true);}
    finally {setBusy(false);}
  }
  panel.addEventListener('click', async event => {
    const button = event.target.closest('button'); if (!button || busy) return;
    if (button.dataset.edit) edit(users.find(u=>u.username===button.dataset.edit));
    const action = button.dataset.delete ? 'deleteAdminUser' : button.dataset.unlink ? 'adminUnlinkLine' : '';
    if (!action) return;
    const user = users.find(u=>u.username===(button.dataset.delete || button.dataset.unlink)); if (!user) return;
    const token = sessionToken;
    const result = await Swal.fire({title:action==='deleteAdminUser' ? 'ลบบัญชีผู้ใช้?' : 'ยกเลิกการผูก LINE?', text:action==='deleteAdminUser' ? `ลบ ${user.username} และการผูก LINE บัญชีนี้จะเข้าใช้งานไม่ได้` : `ยกเลิกการผูก LINE ของ ${user.username} และให้ผู้ใช้ผูกใหม่`, icon:'warning', showCancelButton:true, confirmButtonText:'ยืนยัน', cancelButtonText:'ยกเลิก'});
    if (result.isConfirmed && token === sessionToken && !busy) await mutate(action,{username:user.username,revision:user.revision});
  });
  el('au-form').addEventListener('submit',event=>{event.preventDefault(); if(busy)return; mutate('saveAdminUser',{mode:editing?'update':'create',username:el('au-username').value.trim(),revision:editing?.revision,userData:{fullName:el('au-name').value.trim(),password:el('au-password').value,role:el('au-role').value}}); el('au-password').value='';});
  el('au-add').onclick=()=>edit(null); el('au-cancel').onclick=resetForm; el('au-refresh').onclick=load;
  el('au-search').oninput=render; el('au-filter').onchange=render;
  window.loadAdminUsers=load;
  window.openAdminModal=()=>{el('adminModal').classList.remove('hidden'); switchAdminTab('users'); load();};
  const close = window.closeAdminModal;
  window.closeAdminModal=()=>{request++;users=[];resetForm();render();message('');close();};
  const logout = window.logout;
  window.logout=function(){closeAdminModal();return logout.apply(this,arguments);};
})();
