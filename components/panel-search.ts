// Panel list search lives in lib/text-fold (dec31-next119) so client
// lists and server Prisma searches share one matcher; re-exported
// here for the components that already import it from this path.
export {matchPanelSearch} from '@/lib/text-fold';
