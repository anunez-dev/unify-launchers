// Steam's own buttons and fields come with very specific rules: that is what "!important" is for.
export const styles = `
.bib {
	--bib-text: #dfe3e6;
	--bib-soft: #9aa3ad;
	--bib-main: #1a9fff;
	--bib-wrong: #ffb45c;
	--bib-raised: #2a323d;
	--bib-line: #303946;
	display: flex;
	flex-direction: column;
	color: var(--bib-text);
	font-size: 13px;
	line-height: 1.4;
	user-select: none;
}
.bib h2, .bib h3, .bib p { margin: 0; padding: 0; text-transform: none; letter-spacing: 0; }
.bib h2 { font-size: 22px; font-weight: 700; line-height: 1.2; color: #fff; }
.bib h3 { font-size: 15px; font-weight: 500; line-height: 1.3; color: #fff; }
.bib-soft { color: var(--bib-soft); font-variant-numeric: tabular-nums; }
.bib-problem { color: var(--bib-wrong); }
.bib-answer { overflow-wrap: anywhere; user-select: text; }
.bib-answer .bib-problem { margin-top: 6px; }

.bib-top { display: flex; flex-direction: column; gap: 4px; padding-bottom: 28px; }
.bib-top > .bib-answer { margin-top: 8px; }

.bib-progress { height: 4px; margin-top: 8px; border-radius: 2px; background: var(--bib-line); overflow: hidden; }
.bib-progress > div { height: 100%; background: var(--bib-main); transition: width .25s linear; }

.bib-launcher { --edge: #7d8895; display: flex; flex-direction: column; gap: 8px; padding-bottom: 26px; }
.bib-launcher[data-launcher="ubisoft"] { --edge: #8f86ff; }
.bib-launcher[data-launcher="epic"] { --edge: #e4e4e4; }
.bib-launcher[data-launcher="battlenet"] { --edge: #2f9bff; }
.bib-launcher[data-launcher="ea"] { --edge: #ff5d52; }
.bib-launcher[data-launcher="rockstar"] { --edge: #f7b522; }
.bib-line { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 20px; }
.bib-shelf + .bib-line { min-height: 30px; }
.bib-line > .bib-button { flex: none; }

/* The covers stand on the edge of the shelf. */
.bib-shelf { display: grid; grid-template-columns: repeat(8, 1fr); align-items: end; gap: 5px; padding: 0 4px; border-bottom: 4px solid var(--edge); border-radius: 0 0 2px 2px; }
.bib-shelf[data-empty] { border-color: var(--bib-line); }
.bib-cover { display: block; box-sizing: border-box; width: 100%; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 2px 2px 0 0; background: var(--bib-raised); }
.bib-untold { padding: 3px; overflow: hidden; font-size: 7px; line-height: 1.2; overflow-wrap: anywhere; color: var(--bib-soft); }
.bib-gap { background: none; border: 1px dashed var(--bib-line); border-bottom: 0; }

.bib-option { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 18px 0; border-top: 1px solid var(--bib-line); }
.bib-key { display: flex; align-items: center; gap: 8px; width: 100%; }
.bib-key > :first-child, .bib-key .DialogInput_Wrapper { flex: 1; min-width: 0; margin: 0 !important; }
.bib-pair { display: flex; gap: 8px; }

.bib .bib-button {
	width: auto !important;
	min-width: 0 !important;
	box-sizing: border-box !important;
	height: 30px !important;
	margin: 0 !important;
	padding: 0 14px !important;
	border: 0 !important;
	border-radius: 3px !important;
	background: var(--bib-raised) !important;
	box-shadow: none !important;
	color: var(--bib-text) !important;
	font-size: 13px !important;
	font-weight: 500 !important;
	line-height: 1 !important;
	white-space: nowrap;
	text-align: center;
	cursor: pointer;
}
.bib .bib-top > .bib-button { align-self: stretch; height: 40px !important; margin-top: 12px !important; font-size: 15px !important; }
.bib .bib-key .bib-button, .bib .bib-key .DialogInput { height: 34px !important; }
.bib .bib-key .DialogInput { padding: 0 10px !important; font-size: 13px !important; }
.bib .bib-button:hover:enabled { background: #3a4553 !important; }
.bib .bib-main { background: #1572c4 !important; color: #fff !important; }
.bib .bib-main:hover:enabled { background: #1c86e3 !important; }
.bib .bib-danger { background: #a8322d !important; color: #fff !important; }
.bib .bib-danger:hover:enabled { background: #c23d37 !important; }
.bib .bib-quiet { padding: 0 !important; background: none !important; color: var(--bib-soft) !important; }
.bib .bib-quiet:hover:enabled { background: none !important; color: #fff !important; text-decoration: underline; }
.bib .bib-button:disabled, .bib .bib-button.Disabled { opacity: .45; cursor: default; }
.bib .bib-button:focus-visible { outline: 2px solid #fff !important; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .bib-progress > div { transition: none; } }
`;
