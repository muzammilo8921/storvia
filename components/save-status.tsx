'use client';
// One save-status dot for every panel settings form: amber = unsaved /
// saving, green = saved. Same words everywhere so owner + seller read
// it the same way. `savedLabel` lets action forms say e.g. "Set".
export function SaveStatus({dirty:dirtyRaw,busy:busyRaw,savedLabel:savedRaw='Saved',dirtyLabel:dirtyLabelRaw='Unsaved changes'}:{
  dirty:boolean;busy?:boolean;savedLabel?:string;dirtyLabel?:string;
}){
  // Corrupt props (dirty:"false" / busy:"false" strings, object
  // labels) read "Saving…" forever or crashed the form (next83
  // probe). Only a real true is dirty/busy; labels are text.
  const dirty=dirtyRaw===true,busy=busyRaw===true;
  const savedLabel=typeof savedRaw==='string'&&savedRaw?savedRaw.slice(0,80):'Saved';
  const dirtyLabel=typeof dirtyLabelRaw==='string'&&dirtyLabelRaw?dirtyLabelRaw.slice(0,120):'Unsaved changes';
  return <span role="status" style={{display:'inline-flex',alignItems:'center',gap:7,
    fontWeight:650,fontSize:13.5,minHeight:44}}>
    <span aria-hidden="true" style={{width:10,height:10,borderRadius:'50%',flex:'none',
      background:busy||dirty?'#f59e0b':'#22c55e'}}/>
    {busy?'Saving…':dirty?dirtyLabel:savedLabel}
  </span>;
}
