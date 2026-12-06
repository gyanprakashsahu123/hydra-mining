import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { beginCell } from '@ton/core';
import {
  Activity, ArrowDownToLine, ArrowUpRight, Check, ChevronRight, CircleHelp,
  Clock3, Coins, Copy, Cpu, Gift, Home, Layers3, ListChecks, Menu, Pickaxe,
  ShieldCheck, Sparkles, Trophy, Users, Wallet, Zap, Plus, Pencil, Trash2,
  ExternalLink, CheckCircle2, Clock3 as ClockIcon, XCircle, Save, CalendarCheck, RotateCw, Info
} from 'lucide-react';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'https://web-01-3d48a8.subhub.tr').replace(/\/$/, '');
const nav = [
  { id:'home', label:'Home', icon:Home }, { id:'rigs', label:'Rigs', icon:Cpu },
  { id:'daily', label:'Daily', icon:Gift }, { id:'contest', label:'Contest', icon:Trophy },
  { id:'more', label:'More', icon:Menu }, { id:'about', label:'About', icon:Info },
];
const styles = {
  Nebula:['mint','N','STARTER'], Vortex:['cyan','V','ADVANCED'], Titan:['lime','T','PRO'],
  Pulsar:['green','P','ELITE'], Obsidian:['gold','O','ULTIMATE']
};
const fmt = (n,d=4) => Number(n || 0).toLocaleString('en-US',{maximumFractionDigits:d});

function App(){
  const [page,setPage]=useState('home'), [subPage,setSubPage]=useState('');
  const [rigs,setRigs]=useState([]), [me,setMe]=useState(null), [mining,setMining]=useState({daily_rate:0,unclaimed:0});
  const [referrals,setReferrals]=useState(null), [tasks,setTasks]=useState([]), [userTasks,setUserTasks]=useState([]);
  const [isAdmin,setIsAdmin]=useState(false), [adminTasks,setAdminTasks]=useState([]), [taskSubmissions,setTaskSubmissions]=useState([]), [contestSubmissions,setContestSubmissions]=useState([]);
  const [taskForm,setTaskForm]=useState({title:'',description:'',task_url:'',reward_amount:'10',requires_admin_approval:false,is_active:true,display_order:0});
  const [editingTask,setEditingTask]=useState(null), [proofInputs,setProofInputs]=useState({}), [joinedTaskIds,setJoinedTaskIds]=useState([]);
  const [postUrl,setPostUrl]=useState(''), [notice,setNotice]=useState(''), [loading,setLoading]=useState(true), [busy,setBusy]=useState(false);
  const [claimed,setClaimed]=useState(0), [apiError,setApiError]=useState('');
  const [daily,setDaily]=useState(null), [dailyBusy,setDailyBusy]=useState(false), [spinAnimating,setSpinAnimating]=useState(false), [spinResult,setSpinResult]=useState(null), [wheelRotation,setWheelRotation]=useState(0);
  const [loadingMessage,setLoadingMessage]=useState(0), [clockNow,setClockNow]=useState(Date.now());
  const [tonConnectUI] = useTonConnectUI();
  const tonWallet = useTonWallet();
  const [walletVerified,setWalletVerified]=useState(false), [walletBusy,setWalletBusy]=useState(false);
  const [pendingPayment,setPendingPayment]=useState(null), [paymentBusy,setPaymentBusy]=useState(false);
  const webApp = window.Telegram?.WebApp;
  const initData = webApp?.initData || '';
  const telegramUser = webApp?.initDataUnsafe?.user;
  const authHeaders = useMemo(()=>initData ? {Authorization:`tma ${initData}`} : {},[initData]);
  const showNotice = msg => { setNotice(msg); window.setTimeout(()=>setNotice(''),3500); };
  const request = useCallback(async(path, options={})=>{
    const response=await fetch(`${API_BASE}${path}`,{...options,headers:{'Content-Type':'application/json',...authHeaders,...(options.headers||{})}});
    const data=await response.json().catch(()=>({detail:`HTTP ${response.status}`}));
    if(!response.ok) throw new Error(data.detail || data.message || `Request failed (${response.status})`);
    return data;
  },[authHeaders]);

  const refresh=useCallback(async()=>{
    const loadStartedAt=Date.now();
    if(!initData){ setLoading(false); setApiError('Open HYDRA from its Telegram bot to sign in.'); return; }
    try{
      setApiError('');
      await request('/auth/telegram',{method:'POST',body:JSON.stringify({init_data:initData,referral_code:webApp?.initDataUnsafe?.start_param||null})});
      const [rigData,meData,refData,taskData,dailyData]=await Promise.all([
        request('/rigs'),request('/me'),request('/referrals'),request('/tasks'),request('/daily/status')
      ]);
      setRigs(rigData.rigs||[]); setMe(meData.user?({...meData.user,rigs:meData.rigs||[]}):null); setWalletVerified(!!meData.user?.wallet_verified_at && !!tonWallet?.account?.address && meData.user.wallet_address===tonWallet.account.address); setMining(meData.mining||{daily_rate:0,unclaimed:0}); setIsAdmin(!!meData.is_admin);
      setReferrals(refData); setTasks(taskData.tasks||[]); setUserTasks(taskData.user_tasks||[]); setDaily(dailyData);
    }catch(e){setApiError(e.message);}
    finally{window.setTimeout(()=>setLoading(false),Math.max(0,1500-(Date.now()-loadStartedAt)));}
  },[initData,request,webApp,tonWallet]);
  useEffect(()=>{webApp?.ready?.();webApp?.expand?.();refresh();},[refresh]);
  useEffect(()=>{if(!loading)return;const labels=['Loading your balance…','Loading mining rigs…','Loading community tasks…','Loading referral code…','Preparing your HYDRA account…'];const timer=window.setInterval(()=>setLoadingMessage(v=>(v+1)%labels.length),1100);return()=>window.clearInterval(timer);},[loading]);
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{
    if(tonWallet?.account?.address && me?.wallet_verified_at){
      setWalletVerified(me.wallet_address===tonWallet.account.address);
    } else if(!tonWallet){setWalletVerified(false);}
  },[tonWallet,me?.wallet_address,me?.wallet_verified_at]);

  useEffect(()=>{
    if(!tonWallet)return;
    const item=tonWallet.connectItems?.tonProof;
    if(!item)return; // A restored connection has no fresh proof; require an explicit reconnect.
    if(!('proof' in item)){
      setWalletVerified(false);
      showNotice('This wallet does not support TON proof. Please choose a compatible wallet.');
      tonConnectUI.disconnect().catch(()=>{});
      return;
    }
    let cancelled=false;
    (async()=>{
      setWalletBusy(true);
      try{
        await request('/wallet/verify-proof',{method:'POST',body:JSON.stringify({
          address:tonWallet.account.address, network:tonWallet.account.chain,
          public_key:tonWallet.account.publicKey||null,
          wallet_state_init:tonWallet.account.walletStateInit,
          proof:item.proof
        })});
        if(!cancelled){setWalletVerified(true);showNotice('TON wallet ownership verified.');await refresh();}
      }catch(e){if(!cancelled){setWalletVerified(false);showNotice(e.message);}}
      finally{if(!cancelled)setWalletBusy(false);}
    })();
    return()=>{cancelled=true;};
  },[tonWallet,request,refresh,tonConnectUI]);

  const connectWallet=async()=>{
    if(walletBusy)return;
    try{
      setWalletBusy(true);
      if(tonWallet){await tonConnectUI.disconnect();}
      const challenge=await request('/wallet/proof-payload',{method:'POST',body:JSON.stringify({})});
      await tonConnectUI.setConnectRequestParameters({state:'ready',value:{tonProof:challenge.payload}});
      await tonConnectUI.openModal();
    }catch(e){showNotice(e.message||'Could not start TON wallet connection.');}
    finally{setWalletBusy(false);}
  };

  const verifyPendingPayment=async(intentId)=>{
    setPaymentBusy(true);
    try{
      for(let i=0;i<25;i++){
        const d=await request('/payments/verify',{method:'POST',body:JSON.stringify({payment_intent_id:intentId})});
        if(d.status==='verified'){setPendingPayment(null);showNotice('Payment verified. Your mining rig is now active.');await refresh();return;}
        await new Promise(resolve=>window.setTimeout(resolve,3000));
      }
      showNotice('Payment is not indexed yet. Use Verify Payment again in a moment.');
    }catch(e){showNotice(e.message);}
    finally{setPaymentBusy(false);}
  };

  const buyRig=async(rig)=>{
    if(!walletVerified)return connectWallet();
    if(paymentBusy)return;
    try{
      setPaymentBusy(true);
      const intent=await request('/payments/rig-intent',{method:'POST',body:JSON.stringify({rig_id:rig.id,quantity:1})});
      setPendingPayment({id:intent.payment.id,rigName:rig.name});
      const comment=beginCell().storeUint(0,32).storeStringTail(intent.memo).endCell().toBoc().toString('base64');
      await tonConnectUI.sendTransaction({validUntil:Math.floor(Date.now()/1000)+1200,messages:[{address:intent.destination_wallet,amount:String(intent.amount_nano),payload:comment}]});
      setPaymentBusy(false);
      await verifyPendingPayment(intent.payment.id);
    }catch(e){showNotice(e.message||'TON transaction was not completed.');setPaymentBusy(false);}
  };

  const loadMore=async(which)=>{
    setSubPage(which);setPage('more');
    if(!initData)return;
    try{
      if(which==='referrals'){const d=await request('/referrals');setReferrals(d);}
      if(which==='tasks'){const d=await request('/tasks');setTasks(d.tasks||[]);setUserTasks(d.user_tasks||[]);}
      if(which==='admin-tasks'){if(!isAdmin)throw new Error('Admin access required');const [a,s]=await Promise.all([request('/admin/tasks'),request('/admin/tasks/submissions')]);setAdminTasks(a.tasks||[]);setTaskSubmissions(s.submissions||[]);}
      if(which==='admin-contest'){if(!isAdmin)throw new Error('Admin access required');const d=await request('/admin/contest/submissions');setContestSubmissions(d.submissions||[]);}
    }catch(e){showNotice(e.message);}
  };
  const claim=async()=>{
    if(!initData)return showNotice('Open this app inside Telegram first.');
    if(busy)return;setBusy(true);
    try{const d=await request('/mining/claim',{method:'POST',body:JSON.stringify({})});setClaimed(v=>v+Number(d.claimed||0));showNotice(`Claimed ${fmt(d.claimed)} HYDRA`);await refresh();}
    catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const loadDailyStatus=async()=>{try{const d=await request('/daily/status');setDaily(d);return d;}catch(e){showNotice(e.message);}};
  const claimCheckin=async()=>{
    if(dailyBusy||!daily?.checkin_available)return;setDailyBusy(true);
    try{const d=await request('/daily/checkin',{method:'POST',body:JSON.stringify({})});setMe(v=>v?({...v,balance:d.balance??v.balance}):v);setDaily(d.status);showNotice(`Day ${d.day} check-in complete: +${fmt(d.reward)} HYDRA`);}
    catch(e){showNotice(e.message);await loadDailyStatus();}finally{setDailyBusy(false);}
  };
  const spinWheel=async()=>{
    if(dailyBusy||!daily?.spin_available)return;setDailyBusy(true);setSpinAnimating(true);setSpinResult(null);setWheelRotation(0);
    try{const d=await request('/daily/spin',{method:'POST',body:JSON.stringify({})});setMe(v=>v?({...v,balance:d.balance??v.balance}):v);setDaily(d.status);const reward=Number(d.reward);setSpinResult(reward);setWheelRotation(1800+(330-((reward-1)*60)));showNotice(`You won ${fmt(d.reward)} HYDRA!`);}
    catch(e){showNotice(e.message);await loadDailyStatus();}
    finally{window.setTimeout(()=>setSpinAnimating(false),2400);setDailyBusy(false);}
  };
  const submitContest=async e=>{
    e.preventDefault();if(!postUrl.trim())return showNotice('Enter your public post URL.');
    try{setBusy(true);await request('/contest/submit',{method:'POST',body:JSON.stringify({post_url:postUrl.trim()})});setPostUrl('');showNotice('Contest post submitted for admin review.');}
    catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const completeTask=async task=>{
    try{setBusy(true);const d=await request(`/tasks/${task.id}/complete`,{method:'POST',body:JSON.stringify({})});
      const latest=await request('/tasks');setTasks(latest.tasks||[]);setUserTasks(latest.user_tasks||[]);await refresh();
      showNotice(d.status==='pending'?'Task submitted for admin review.':`Task completed. +${fmt(d.reward)} HYDRA added.`);
    }catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const submitTaskProof=async task=>{
    const proof=(proofInputs[task.id]||'').trim();if(!proof)return showNotice('Enter the public proof URL first.');
    try{setBusy(true);const d=await request(`/tasks/${task.id}/complete`,{method:'POST',body:JSON.stringify({proof_url:proof})});
      const latest=await request('/tasks');setTasks(latest.tasks||[]);setUserTasks(latest.user_tasks||[]);await refresh();setProofInputs(v=>({...v,[task.id]:''}));showNotice(d.message||'Submitted for admin review.');
    }catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const saveTask=async e=>{
    e.preventDefault();try{setBusy(true);const payload={...taskForm,task_url:taskForm.task_url.trim()||null,reward_amount:Number(taskForm.reward_amount),display_order:Number(taskForm.display_order)};
      const path=editingTask?`/admin/tasks/${editingTask}`:'/admin/tasks';
      const d=await request(path,{method:editingTask?'PATCH':'POST',body:JSON.stringify(payload)});
      setAdminTasks(rows=>editingTask?rows.map(x=>x.id===editingTask?d.task:x):[d.task,...rows]);
      setTaskForm({title:'',description:'',task_url:'',reward_amount:'10',requires_admin_approval:false,is_active:true,display_order:0});setEditingTask(null);showNotice(editingTask?'Task updated.':'Community task created.');
    }catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const editTask=task=>{setEditingTask(task.id);setTaskForm({title:task.title||'',description:task.description||'',task_url:task.task_url||'',reward_amount:String(task.reward_amount??10),requires_admin_approval:!!task.requires_admin_approval,is_active:!!task.is_active,display_order:task.display_order||0});window.scrollTo({top:0,behavior:'smooth'});};
  const toggleTask=async task=>{try{const d=await request(`/admin/tasks/${task.id}`,{method:'PATCH',body:JSON.stringify({is_active:!task.is_active})});setAdminTasks(rows=>rows.map(x=>x.id===task.id?d.task:x));showNotice(d.task.is_active?'Task activated.':'Task deactivated.');}catch(e){showNotice(e.message);}};
  const removeTask=async task=>{if(!window.confirm(`Delete or deactivate “${task.title}”?`))return;try{const d=await request(`/admin/tasks/${task.id}`,{method:'DELETE'});setAdminTasks(rows=>rows.filter(x=>x.id!==task.id));showNotice(d.message||'Task removed.');}catch(e){showNotice(e.message);}};
  const reviewTask=async(submission,approved)=>{try{setBusy(true);await request(`/admin/tasks/submissions/${submission.id}/review`,{method:'POST',body:JSON.stringify({approved,note:''})});const [a,s]=await Promise.all([request('/admin/tasks'),request('/admin/tasks/submissions')]);setAdminTasks(a.tasks||[]);setTaskSubmissions(s.submissions||[]);showNotice(approved?'Task approved and reward credited.':'Task rejected.');}catch(e){showNotice(e.message);}finally{setBusy(false);}};
  const reviewContest=async(submission,approved)=>{const action=approved?'approve':'reject';if(!window.confirm(`${action[0].toUpperCase()+action.slice(1)} this contest post${approved?' and credit '+fmt(submission.reward_amount)+' HYDRA':''}?`))return;try{setBusy(true);await request(`/admin/contest/${submission.id}/review`,{method:'POST',body:JSON.stringify({approved,note:''})});const d=await request('/admin/contest/submissions');setContestSubmissions(d.submissions||[]);showNotice(approved?`Contest approved. +${fmt(submission.reward_amount)} HYDRA credited.`:'Contest submission rejected.');}catch(e){showNotice(e.message);}finally{setBusy(false);}};

  const copyReferral=async()=>{
    const code=referrals?.referral_code || me?.referral_code;
    if(!code)return showNotice('Referral code is not available yet.');
    const link=`https://t.me/${import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'YOUR_HYDRA_BOT'}?start=${code}`;
    try{await navigator.clipboard.writeText(link);showNotice('Referral link copied.');}catch{showNotice(link);}
  };
  const openPage=id=>{setPage(id);setSubPage('');};
  const totalRigs=(me?.rigs||[]).length;
  const userName=telegramUser?.first_name || me?.first_name || 'Miner';
  const title=page==='home'?'Mine. Earn. Grow.':page==='rigs'?'Mining rigs':page==='daily'?'Daily rewards':page==='about'?'About HYDRA':page==='contest'?'Promotion contest':subPage==='tasks'?'Community tasks':subPage==='referrals'?'Referral program':subPage==='withdraw'?'Withdraw HYDRA':subPage==='admin-tasks'?'Task manager':subPage==='admin-contest'?'Contest review':'HYDRA';

  return <div className="app-shell">
    {loading&&<div className="hydra-splash"><div className="splash-brand"><span className="splash-mark"><Zap size={35} fill="currentColor"/></span><b>HYDRA</b><small>MINING PROTOCOL</small></div><div className="splash-loader"><i/></div><p>{['Loading your balance…','Loading mining rigs…','Loading community tasks…','Loading referral code…','Preparing your HYDRA account…'][loadingMessage]}</p><span className="splash-sub">SECURELY CONNECTING TO TON</span></div>}
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="topbar"><button className="brand" onClick={()=>openPage('home')}><span className="brand-mark"><Zap size={19} fill="currentColor"/></span><span><b>HYDRA</b><small>MINING PROTOCOL</small></span></button><div className="top-actions"><span className="network-pill"><i/> TON NETWORK</span><button className="wallet-btn" onClick={walletVerified?()=>tonConnectUI.disconnect():connectWallet} disabled={walletBusy}><Wallet size={16}/><span>{walletBusy?'Verifying…':walletVerified?(tonWallet?.account?.address?`${tonWallet.account.address.slice(0,6)}…${tonWallet.account.address.slice(-5)}`:'Wallet verified'):tonWallet?'Verify wallet':'Connect wallet'}</span></button></div></header>
    <main className="main-wrap">
      <div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> MINING ECOSYSTEM</div><h1>{title}</h1><p>{page==='home'?'Your live mining operation.':page==='rigs'?'Live rig catalogue from HYDRA backend.':page==='contest'?'Submit a public post for admin review.':'Manage your HYDRA account.'}</p></div><div className="user-chip"><div className="avatar">{userName.slice(0,1).toUpperCase()}</div><span><b>{userName}</b><small>{initData?'Telegram account':'Not signed in'}</small></span><ChevronRight size={15}/></div></div>
      {!loading&&apiError&&<div className="notice-card"><ShieldCheck size={17}/><div><b>Telegram sign-in required / API error</b><p>{apiError}</p></div></div>}
      {page==='home'&&<>
        <section className="hero-card"><div className="hero-top"><span className="section-tag"><Activity size={13}/> MINING OVERVIEW</span><span className="status"><i/> LIVE DATA</span></div><div className="balance-label">TOTAL HYDRA BALANCE</div><div className="balance">{fmt(me?.balance,4)} <span>HYDRA</span></div><div className="balance-foot"><span className="positive"><ArrowUpRight size={14}/> {fmt(mining.daily_rate,4)} HYDRA/day</span><span>Account balance</span></div><div className="hero-divider"/><div className="hero-stats"><div><small>MINING SPEED</small><b>{fmt(mining.daily_rate,2)} <em>HYDRA/day</em></b></div><div><small>ACTIVE RIGS</small><b>{totalRigs} <em>units</em></b></div><div><small>UNCLAIMED</small><b>{fmt(mining.unclaimed,6)} <em>HYDRA</em></b></div></div><div className="claim-area"><div><small>AVAILABLE TO CLAIM</small><b>{fmt(mining.unclaimed,6)} <span>HYDRA</span></b></div><button className="claim-btn" onClick={claim} disabled={busy}><Zap size={16} fill="currentColor"/> {busy?'WAIT…':'CLAIM'}</button></div><div className="progress-track"><i style={{width:'100%'}}/></div><div className="progress-caption"><span>Mining accrues continuously</span><span>No expiry</span></div></section>
        <div className="section-heading"><div><span className="eyebrow">YOUR OPERATION</span><h2>Mining dashboard</h2></div><button className="text-link" onClick={()=>openPage('rigs')}>View rigs <ArrowUpRight size={15}/></button></div>
        <div className="metric-grid"><Metric icon={Pickaxe} label="Mining power" value={fmt(mining.daily_rate,2)} unit="HYDRA / DAY" color="green"/><Metric icon={Layers3} label="Owned rigs" value={totalRigs} unit="TOTAL UNITS" color="cyan"/><Metric icon={Coins} label="Claimed this session" value={fmt(claimed,4)} unit="HYDRA" color="gold"/></div>
        <div className="action-grid"><button className="action-card" onClick={()=>openPage('rigs')}><span className="action-icon green"><Cpu/></span><b>View mining rigs</b><small>Browse available production</small><ChevronRight/></button><button className="action-card" onClick={()=>openPage('contest')}><span className="action-icon gold"><Trophy/></span><b>Promotion contest</b><small>12.5 HYDRA when approved</small><ChevronRight/></button></div>
        <div className="notice-card"><Sparkles size={17}/><div><b>Mining never sleeps</b><p>Rewards accumulate every second and remain available until claimed.</p></div></div>
      </>}
      {page==='rigs'&&<><section className="rig-summary"><div><small>COMBINED MINING SPEED</small><b>{fmt(mining.daily_rate,2)} <span>HYDRA/day</span></b><p>{totalRigs} active rig units</p></div><div className="summary-orb"><Cpu size={28}/></div></section><div className="section-heading"><div><span className="eyebrow">BUILD YOUR POWER</span><h2>Available mining rigs</h2></div><span className="small-muted">{rigs.length} RIG CLASSES</span></div><div className="rig-list">{rigs.map(r=>{const [color,mark,tier]=styles[r.name]||['green',r.name?.[0]||'R','RIG'];const owned=(me?.rigs||[]).filter(x=>Number(x.rig_id)===Number(r.id)).length;const isFree=r.name==='Free Miner';return <div className="rig-card" key={r.id}><RigGlyph rig={{color,mark}}/><div className="rig-info"><div className="rig-name-row"><h3>{r.name}</h3><span className={`tier ${color}`}>{tier}</span></div><div className="rig-spec"><span><small>PRICE</small><b>{r.price_ton} TON</b></span><span><small>PRODUCTION</small><b className="green-text">{r.mining_rate} HYDRA/day</b></span></div><div className="owned">Owned: <b>{owned}</b></div></div>{isFree?(owned>0?<span className="buy-btn rig-owned"><CheckCircle2 size={15}/> Active</span>:<span className="buy-btn">Assigning…</span>):<button className="buy-btn" disabled={paymentBusy} onClick={()=>buyRig(r)}><Wallet size={15}/>{walletVerified?'Buy rig':'Connect wallet'}</button>}</div>})}</div>{pendingPayment&&<div className="notice-card payment-pending"><ClockIcon size={17}/><div><b>{pendingPayment.rigName} payment pending</b><p>We are checking TON mainnet for your exact payment and memo.</p><button className="text-link" disabled={paymentBusy} onClick={()=>verifyPendingPayment(pendingPayment.id)}>{paymentBusy?'Checking…':'Verify payment now'}</button></div></div>}</>}
      {page==='daily'&&<DailyPage daily={daily} now={clockNow} busy={dailyBusy} spinAnimating={spinAnimating} spinResult={spinResult} wheelRotation={wheelRotation} onCheckin={claimCheckin} onSpin={spinWheel}/>}
      {page==='about'&&<AboutPage/>}
      {page==='contest'&&<><section className="contest-hero"><div className="contest-icon"><Trophy size={27}/></div><span className="section-tag">COMMUNITY PROMOTION</span><h2>Share HYDRA.<br/><span>Earn rewards.</span></h2><p>Publish a public post about the HYDRA mining bot, include your personal referral link and submit its URL for admin review.</p><div className="reward-chip"><Gift size={16}/><b>12.5 HYDRA</b><span>per approved post</span></div></section><section className="form-card"><div className="form-title"><div><span className="eyebrow">SUBMISSION</span><h3>Submit your post</h3></div><span className="daily-pill"><Clock3 size={13}/> 1 per day</span></div><form onSubmit={submitContest}><label htmlFor="postUrl">PUBLIC POST URL</label><input id="postUrl" value={postUrl} onChange={e=>setPostUrl(e.target.value)} placeholder="https://..." type="url" required/><button className="primary-btn full" disabled={busy}>{busy?'Submitting…':'Submit for review'} <ArrowUpRight size={16}/></button></form><p className="fine-print">Submissions are pending until approved by an administrator.</p></section></>}
      {page==='more'&&<MorePage subPage={subPage} onNavigate={loadMore} onCopy={copyReferral} referrals={referrals} tasks={tasks} userTasks={userTasks} showNotice={showNotice} onCompleteTask={completeTask} proofInputs={proofInputs} setProofInputs={setProofInputs} joinedTaskIds={joinedTaskIds} setJoinedTaskIds={setJoinedTaskIds} onSubmitProof={submitTaskProof} isAdmin={isAdmin} adminTasks={adminTasks} taskSubmissions={taskSubmissions} taskForm={taskForm} setTaskForm={setTaskForm} editingTask={editingTask} setEditingTask={setEditingTask} onSaveTask={saveTask} onEditTask={editTask} onToggleTask={toggleTask} onDeleteTask={removeTask} onReviewTask={reviewTask} contestSubmissions={contestSubmissions} onReviewContest={reviewContest} busy={busy}/>}
    </main>
    <nav className="bottom-nav">{nav.map(item=>{const Icon=item.icon;return <button key={item.id} className={page===item.id?'active':''} onClick={()=>openPage(item.id)}><Icon size={19}/><span>{item.label}</span></button>})}</nav>
    {notice&&<div className="toast"><Check size={16}/>{notice}</div>}
    <div className="demo-banner"><ShieldCheck size={13}/> TON MAINNET · {walletVerified?'WALLET VERIFIED':'CONNECT WALLET TO PURCHASE RIGS'}</div>
  </div>;
}
function remainingLabel(target,now){if(!target)return 'Available now';const ms=Math.max(0,new Date(target).getTime()-now);if(!ms)return 'Available now';const h=Math.floor(ms/3600000),m=Math.floor((ms%3600000)/60000),s=Math.floor((ms%60000)/1000);return `${h}h ${m}m ${s}s`;}
function DailyPage({daily,now,busy,spinAnimating,spinResult,wheelRotation,onCheckin,onSpin}){
  const rawStreak=Number(daily?.checkin_streak||0);
  const streak=(daily?.checkin_available&&rawStreak>=7)?0:rawStreak;
  const nextDay=daily?.checkin_available?(streak>=7?1:streak+1):(streak||1);
  const rewards=[1,1.5,2,2.5,3,3.5,4];
  return <>
    <section className="daily-hero"><div className="daily-hero-icon"><CalendarCheck size={23}/></div><span className="eyebrow">DAILY REWARDS</span><h2>Come back. Check in. Earn.</h2><p>Claim one reward every 24 hours and build your 7-day streak.</p><div className="daily-streak"><b>{streak}</b><span>DAY STREAK</span></div></section>
    <div className="section-heading"><div><span className="eyebrow">7-DAY CHECK-IN</span><h2>Your daily reward path</h2></div><span className="small-muted">24H COOLDOWN</span></div>
    <div className="checkin-grid">{rewards.map((reward,i)=>{const day=i+1,done=streak>=day;const active=daily?.checkin_available&&day===nextDay;return <div key={day} className={`checkin-day ${done?'done':''} ${active?'current':''}`}><small>DAY {day}</small><b>{reward}</b><span>HYDRA</span>{done?<CheckCircle2 size={15}/>:active?<span className="day-ready">READY</span>:<span className="day-lock">LOCKED</span>}</div>;})}</div>
    <section className="daily-action-card"><div><span className="eyebrow">NEXT CHECK-IN</span><h3>{daily?.checkin_available?`Day ${nextDay} is ready`:'Your next reward unlocks in'}</h3><p>{daily?.checkin_available?`Claim ${rewards[nextDay-1]} HYDRA now.`:remainingLabel(daily?.checkin_next_at,now)}</p></div><button className="primary-btn" disabled={busy||!daily?.checkin_available} onClick={onCheckin}>{busy?'PLEASE WAIT':daily?.checkin_available?'CHECK IN':'LOCKED'} <CalendarCheck size={15}/></button></section>
    <div className="section-heading"><div><span className="eyebrow">LUCKY REWARD</span><h2>Daily free spin</h2></div><span className="small-muted">ONCE EVERY 24H</span></div>
    <section className="spin-card"><div className={`spin-wheel ${spinAnimating?'spinning':''}`} style={{transform:`rotate(${wheelRotation}deg)`}}><div className="wheel-labels"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span></div><div className="wheel-center">HYDRA</div></div><p>Every reward has an equal 1-in-6 chance. The server selects the winning reward.</p>{spinResult!==null&&<div className="spin-win">YOU WON <b>{fmt(spinResult)} HYDRA</b></div>}<button className="primary-btn full" disabled={busy||!daily?.spin_available} onClick={onSpin}>{busy?'SPINNING…':daily?.spin_available?'SPIN FOR FREE':'NEXT SPIN IN '+remainingLabel(daily?.spin_next_at,now)} <RotateCw size={15}/></button></section>
    <p className="fine-print">Check-in and spin rewards are credited by the HYDRA backend. Check-in streaks restart after a missed 24-hour check-in window; spin cooldowns are tracked independently.</p>
  </>;
}
function AboutPage(){return <>
  <section className="about-hero"><img src="/hydra-token-logo.webp" alt="HYDRA token logo"/><span className="eyebrow">THE HYDRA ECOSYSTEM</span><h2>HYDRA Miner</h2><p className="about-ticker">$HYDRA</p><p>HYDRA is a TON-based Jetton token powering the HYDRA Miner ecosystem.</p></section>
  <section className="about-card"><span className="eyebrow">TECHNICAL DETAILS</span><div className="about-row"><span>Blockchain</span><b>TON</b></div><div className="about-row"><span>Token Standard</span><b>Jetton</b></div><div className="about-row"><span>Algorithm</span><b>Proof-of-Liquidity (PoL)</b></div><div className="about-row"><span>Total Supply</span><b>10,000,000 $HYDRA</b></div></section>
  <section className="about-card"><span className="eyebrow">JETTON SMART CONTRACT</span><code className="about-contract">EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_</code><button className="copy-contract" onClick={()=>navigator.clipboard?.writeText('EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_')}>Copy contract address</button></section>
  <section className="about-card"><span className="eyebrow">PROJECT LINKS</span><a className="about-link" href="https://tonhydra.com" target="_blank" rel="noreferrer">Project Website <ExternalLink size={14}/></a><a className="about-link" href="https://tonviewer.com/EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_" target="_blank" rel="noreferrer">View on Tonviewer <ExternalLink size={14}/></a><a className="about-link" href="https://ton.app" target="_blank" rel="noreferrer">TON.app <ExternalLink size={14}/></a></section>
</>;}

function RigGlyph({rig}){return <div className={`rig-glyph ${rig.color}`}><span>{rig.mark}</span><i/><b/></div>}
function Metric({icon:Icon,label,value,unit,color}){return <div className="metric-card"><span className={`metric-icon ${color}`}><Icon size={17}/></span><small>{label}</small><b>{value}</b><em>{unit}</em></div>}
function MorePage({subPage,onNavigate,onCopy,referrals,tasks,userTasks,showNotice,onCompleteTask,proofInputs,setProofInputs,joinedTaskIds,setJoinedTaskIds,onSubmitProof,isAdmin,adminTasks,taskSubmissions,taskForm,setTaskForm,editingTask,setEditingTask,onSaveTask,onEditTask,onToggleTask,onDeleteTask,onReviewTask,contestSubmissions,onReviewContest,busy}){
  if(subPage==='tasks')return <><div className="section-heading"><div><span className="eyebrow">EARN MORE</span><h2>Community tasks</h2></div></div>
    {tasks.length===0&&<div className="notice-card"><ListChecks size={17}/><div><b>No active tasks right now</b><p>Check back later for new community tasks.</p></div></div>}
    {tasks.map(t=>{const record=userTasks.find(x=>x.task_id===t.id);const status=record?.status;const completed=['completed','approved'].includes(status);return <div className="task-card task-card-expanded" key={t.id}><div className="task-icon"><ListChecks/></div><div className="task-copy"><b>{t.title}</b><small>{t.description||'Community task'}</small><span>+{fmt(t.reward_amount)} HYDRA</span>{t.task_url&&<a className="task-url" href={t.task_url} target="_blank" rel="noreferrer" onClick={()=>setJoinedTaskIds(ids=>ids.includes(t.id)?ids:[...ids,t.id])}>Open community link <ExternalLink size={11}/></a>}
      {t.requires_admin_approval&&!record&&(!t.task_url||joinedTaskIds.includes(t.id))&&<input className="task-proof-input" type="url" placeholder="Paste public proof URL" value={proofInputs[t.id]||''} onChange={e=>setProofInputs(v=>({...v,[t.id]:e.target.value}))}/>}
      </div>{completed?<span className="task-status done"><CheckCircle2 size={13}/> {status}</span>:status==='pending'?<span className="task-status pending"><ClockIcon size={13}/> Pending</span>:status==='rejected'?<span className="task-status rejected"><XCircle size={13}/> Rejected</span>:t.requires_admin_approval?<button disabled={busy||!!t.task_url&&!joinedTaskIds.includes(t.id)} onClick={()=>onSubmitProof(t)}>Submit</button>:<button disabled={busy||!!t.task_url&&!joinedTaskIds.includes(t.id)} onClick={()=>onCompleteTask(t)}>Claim</button>}</div>})}
    <p className="fine-print">Community-link tasks are self-reported; HYDRA does not independently verify Telegram membership. Tasks marked for review are rewarded only after admin approval.</p><button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='admin-tasks')return <><div className="section-heading"><div><span className="eyebrow">ADMIN CONTROL</span><h2>Community task manager</h2></div><span className="small-muted">{adminTasks.length} TASKS</span></div>
    <section className="form-card"><div className="form-title"><div><span className="eyebrow">TASK CONFIGURATION</span><h3>{editingTask?'Edit community task':'Create community task'}</h3></div><span className="daily-pill">ADMIN</span></div>
      <form onSubmit={onSaveTask}><label>TASK TITLE</label><input required minLength="2" maxLength="120" value={taskForm.title} onChange={e=>setTaskForm(v=>({...v,title:e.target.value}))} placeholder="Join our official Telegram channel"/>
      <label>DESCRIPTION</label><input value={taskForm.description} onChange={e=>setTaskForm(v=>({...v,description:e.target.value}))} placeholder="Tell users what to do"/>
      <label>COMMUNITY URL</label><input type="url" value={taskForm.task_url} onChange={e=>setTaskForm(v=>({...v,task_url:e.target.value}))} placeholder="https://t.me/..."/>
      <label>REWARD (HYDRA)</label><input type="number" min="0.00000001" step="any" required value={taskForm.reward_amount} onChange={e=>setTaskForm(v=>({...v,reward_amount:e.target.value}))}/>
      <label>DISPLAY ORDER</label><input type="number" min="0" value={taskForm.display_order} onChange={e=>setTaskForm(v=>({...v,display_order:e.target.value}))}/>
      <label className="task-check"><input type="checkbox" checked={taskForm.requires_admin_approval} onChange={e=>setTaskForm(v=>({...v,requires_admin_approval:e.target.checked}))}/> Require proof URL and admin approval</label>
      <label className="task-check"><input type="checkbox" checked={taskForm.is_active} onChange={e=>setTaskForm(v=>({...v,is_active:e.target.checked}))}/> Publish task immediately</label>
      <button className="primary-btn full" disabled={busy}>{busy?'Saving…':editingTask?'Save changes':'Create task'} <Save size={15}/></button>
      {editingTask&&<button type="button" className="cancel-btn" onClick={()=>{setEditingTask(null);setTaskForm({title:'',description:'',task_url:'',reward_amount:'10',requires_admin_approval:false,is_active:true,display_order:0});}}>Cancel editing</button>}</form>
    </section>
    <div className="section-heading"><div><span className="eyebrow">PUBLISHED & DRAFTS</span><h2>All tasks</h2></div></div>
    {adminTasks.map(t=><div className="task-card task-card-expanded" key={t.id}><div className="task-copy"><b>{t.title}</b><small>{t.description||'Community task'} · {t.requires_admin_approval?'Admin approval':'Automatic reward'}</small><span>+{fmt(t.reward_amount)} HYDRA · {t.is_active?'ACTIVE':'INACTIVE'}</span></div><button onClick={()=>onEditTask(t)} title="Edit"><Pencil size={14}/></button><button onClick={()=>onToggleTask(t)} title="Activate/deactivate">{t.is_active?'Pause':'Publish'}</button><button className="danger-task-btn" onClick={()=>onDeleteTask(t)} title="Delete"><Trash2 size={14}/></button></div>)}
    <div className="section-heading"><div><span className="eyebrow">USER SUBMISSIONS</span><h2>Awaiting review ({taskSubmissions.length})</h2></div></div>
    {taskSubmissions.map(x=><div className="task-card task-card-expanded" key={x.id}><div className="task-copy"><b>{x.task?.title||'Community task'}</b><small>User: {x.user_id}</small><span>Reward: {fmt(x.reward_amount)} HYDRA</span>{x.submitted_data?.proof_url&&<a className="task-url" href={x.submitted_data.proof_url} target="_blank" rel="noreferrer">Open proof <ExternalLink size={11}/></a>}</div><button disabled={busy} onClick={()=>onReviewTask(x,true)}>Approve</button><button className="danger-task-btn" disabled={busy} onClick={()=>onReviewTask(x,false)}>Reject</button></div>)}
    <button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='admin-contest')return <><div className="section-heading"><div><span className="eyebrow">ADMIN CONTROL</span><h2>Contest review</h2></div><span className="small-muted">{contestSubmissions.length} PENDING</span></div>
    <p className="fine-print">Review public post links submitted by miners. Approval credits the configured contest reward to the user's HYDRA balance.</p>
    {contestSubmissions.length===0&&<div className="notice-card"><Trophy size={17}/><div><b>No pending contest posts</b><p>New user submissions will appear here for review.</p></div></div>}
    {contestSubmissions.map(x=>{const u=x.user||{};const displayName=[u.first_name,u.last_name].filter(Boolean).join(' ')|| (u.telegram_username?`@${u.telegram_username}`:`User ${u.telegram_id||x.user_id}`);return <div className="task-card task-card-expanded contest-review-card" key={x.id}><div className="task-copy"><b>{displayName}</b><small>{u.telegram_username?`@${u.telegram_username} · `:''}Submitted: {x.submission_date||'Date unavailable'}</small><span>Reward: {fmt(x.reward_amount)} HYDRA · PENDING</span><a className="task-url" href={x.post_url} target="_blank" rel="noreferrer">Open submitted post <ExternalLink size={11}/></a><small>Submission ID: {x.id}</small></div><button disabled={busy} onClick={()=>onReviewContest(x,true)}><CheckCircle2 size={13}/> Approve</button><button className="danger-task-btn" disabled={busy} onClick={()=>onReviewContest(x,false)}><XCircle size={13}/> Reject</button></div>})}
    <button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='referrals')return <><section className="ref-card"><span className="eyebrow">INVITE & EARN</span><h2>Grow the HYDRA network</h2><p>Earn 10 HYDRA when a referred user verifies their wallet.</p><div className="ref-reward"><b>10 HYDRA</b><small>PER VERIFIED REFERRAL</small></div><div className="purchase-line"><span>Your referral code</span><b>{referrals?.referral_code||'Loading…'}</b></div><button className="primary-btn full" onClick={onCopy}><Copy size={16}/> Copy referral link</button></section><div className="notice-card"><Users size={17}/><div><b>{referrals?.referrals?.length||0} referrals</b><p>Referral reward is credited after the referred user's wallet verification.</p></div></div><button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='withdraw')return <><section className="form-card"><span className="eyebrow">PAYOUT REQUEST</span><h2>Withdraw HYDRA</h2><div className="withdraw-min"><small>MINIMUM WITHDRAWAL</small><b>100 HYDRA</b></div><p className="fine-print">Fee: 0 HYDRA. Admin manually reviews and pays withdrawals. Withdrawal requests are disabled until wallet ownership verification is implemented.</p><button className="primary-btn full" onClick={()=>showNotice('Withdrawals are disabled until verified wallet support is implemented.')}><ShieldCheck size={16}/> Temporarily unavailable</button></section><button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  return <div className="more-menu"><button onClick={()=>onNavigate('referrals')}><span className="menu-icon"><Users/></span><span><b>Referrals</b><small>Invite friends · 10 HYDRA reward</small></span><ChevronRight/></button><button onClick={()=>onNavigate('tasks')}><span className="menu-icon"><ListChecks/></span><span><b>Community tasks</b><small>Earn HYDRA rewards for community actions</small></span><ChevronRight/></button>{isAdmin&&<button onClick={()=>onNavigate('admin-tasks')}><span className="menu-icon"><ShieldCheck/></span><span><b>Admin task manager</b><small>Create tasks · manage rewards · review proofs</small></span><ChevronRight/></button>}{isAdmin&&<button onClick={()=>onNavigate('admin-contest')}><span className="menu-icon"><Trophy/></span><span><b>Contest review</b><small>Review post links · approve or reject rewards</small></span><ChevronRight/></button>}<button onClick={()=>onNavigate('withdraw')}><span className="menu-icon"><ArrowDownToLine/></span><span><b>Withdrawals</b><small>Minimum 100 HYDRA · no fee</small></span><ChevronRight/></button><button onClick={()=>showNotice('Contact your HYDRA administrator for support.')}><span className="menu-icon"><CircleHelp/></span><span><b>Help & support</b><small>Get assistance with HYDRA</small></span><ChevronRight/></button><div className="contract-box"><small>HYDRA TOKEN CONTRACT</small><code>EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_</code></div></div>;
}
export default App;
