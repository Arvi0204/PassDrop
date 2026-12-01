/** The name a login is shown and sorted by: its title, else its site, else "Untitled Account". */
export default function displayTitle(item) {
    return item.title?.trim() || item.url?.replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0] || 'Untitled Account';
}
