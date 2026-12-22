/** Route template (Agent 95): Next re-mounts template on every navigation,
 *  so .sv-page enter animation replays per page — smooth page transitions
 *  with zero router code. Reduced-motion handled in animations.css. */
export default function Template({children}:{children:React.ReactNode}){
  return <div className="sv-page">{children}</div>;
}
