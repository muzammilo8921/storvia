export function notificationsFromSettings(settings:any){
  const n=settings?.notifications&&typeof settings.notifications==='object'?settings.notifications:{};
  return{
    orderConfirmation:n.orderConfirmation!==false,
    newOrderSeller:n.newOrderSeller===true,
    sellerEmail:String(n.sellerEmail||settings?.email||'').slice(0,200),
  };
}
