import { Download } from 'lucide-react';

/** The Account page card for exporting the vault. The password dialog and the download are the page's: this only asks for them. */
export default function ExportSection({ onExport }) {
    return (
        <section aria-label="Export logins" className="h-full flex flex-col bg-[#e1eef5]/70 rounded-2xl border border-white/80 p-6 shadow-[0_14px_35px_-8px_rgba(22,44,58,0.18)] backdrop-blur-xl">
            <div className="flex items-center gap-2.5 mb-2">
                <div className="w-8 h-8 rounded-xl bg-[#d0e4ee] border border-[#b8d6e5] text-[#112838] flex items-center justify-center shadow-xs">
                    <Download className="w-4 h-4" />
                </div>
                <h2 className="text-base font-bold text-[#0c1820]">Export logins</h2>
            </div>
            <p className="text-xs text-[#3a5566] mb-4 leading-relaxed">
                Download a CSV of all your logins to move to another password manager.
            </p>
            <button
                type="button"
                onClick={onExport}
                className="mt-auto w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-[#112838] bg-white/80 hover:bg-white border border-white/90 rounded-xl shadow-xs transition-all cursor-pointer"
            >
                <Download className="w-3.5 h-3.5" />
                <span>Export logins</span>
            </button>
        </section>
    );
}
