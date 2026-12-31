// dec30-next99: internet pehle se band ho (data khatam / load-shedding
// par Wi-Fi gaya) aur shopper order dabaye, to request gayi hi nahi —
// lekin catch wala "order ho bhi sakta hai, dobara payment na karein"
// usay dara deta tha, halanke kuch bheja hi nahi gaya tha. Submit se
// pehle ye check: onLine===false ho to tay hai ke kuch nahi gaya.
// onLine===true sirf "shayad hai" hai — beech mein toote to purani
// tay-nahi wali hidayat hi sach rehti hai, wo nahi badli.
export function shopperOffline():boolean{
 try{return typeof navigator!=='undefined'&&navigator.onLine===false}catch{return false}
}
