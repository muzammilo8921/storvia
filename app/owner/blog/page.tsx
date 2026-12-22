import {OwnerBlog} from '@/components/owner-blog';
export const dynamic='force-dynamic';
export default function Page(){
 return <div><h1>Blog</h1><p className="muted">Platform posts · public /blog par dikhte hain</p><OwnerBlog/></div>;
}
