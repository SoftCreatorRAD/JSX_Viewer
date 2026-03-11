import { useState } from "react";

/* ═══════════════════════════════════════════════════════════════
   DATA LAYER
   ═══════════════════════════════════════════════════════════════ */

const LIFECYCLE_PHASES = [
	{ id: "application", label: "Application", order: 1, description: "Loan application is submitted by the borrower." },
	{ id: "initialLE", label: "Initial Loan Estimate (LE)", order: 2, description: "First Loan Estimate disclosure provided to the borrower within 3 business days of application." },
	{ id: "revisedLE", label: "Revised Loan Estimate", order: 3, description: "Updated LE issued when a valid changed circumstance occurs before closing." },
	{ id: "initialCD", label: "Initial Closing Disclosure (CD)", order: 4, description: "First Closing Disclosure provided to the borrower at least 3 business days before consummation." },
	{ id: "revisedCD", label: "Revised Closing Disclosure", order: 5, description: "Updated CD issued when terms change or corrections are needed. May occur multiple times." },
	{ id: "closing", label: "Closing", order: 6, description: "The loan transaction is consummated. Loan documents are signed." },
	{ id: "postConsummation", label: "Post-Consummation", order: 7, description: "Period after closing. Revised CDs may still be issued within regulatory timelines." },
];

const LOAN_STATE_TYPES = [
	{
		id: "AtDisclosure", sortOrder: 1, label: "At Disclosure", xmlValue: "AtDisclosure",
		color: "#b8860b", borderColor: "#a07608", textOnColor: "#fff",
		description: "A snapshot of the loan data on the date that disclosures were disclosed to the borrower.",
		usage: "One LOAN instance per LE or CD disclosure sent to the borrower, up to the point in time of the transaction request.",
		loanRoleType: "SubjectLoan",
		applicableTo: ["Closed Loan", "In Process", "Projected Disclosure"],
		lifecycleNote: "Captured at each disclosure event throughout the origination process — from initial LE through post-consummation revised CDs.",
		cardinality: "Many (one per disclosure event)",
	},
	{
		id: "AtProjectedDisclosure", sortOrder: 2, label: "At Projected Disclosure", xmlValue: "AtProjectedDisclosure",
		color: "#d84315", borderColor: "#bf360c", textOnColor: "#fff",
		description: "A snapshot of the loan data on a future date when disclosures are expected to be disclosed to the borrower, based upon data known at the time of the LOAN container creation.",
		usage: "Sent additionally only for a Projected Disclosure transaction request. Reflects the disclosure being \"previewed\" with the trading partner.",
		loanRoleType: "SubjectLoan",
		applicableTo: ["Projected Disclosure"],
		lifecycleNote: "Represents a future disclosure not yet sent. Positioned after the current date on the timeline.",
		cardinality: "One (only for Projected Disclosure requests)",
	},
	{
		id: "Current", sortOrder: 3, label: "Current", xmlValue: "Current",
		color: "#c62828", borderColor: "#a51d1d", textOnColor: "#fff",
		description: "A snapshot of the loan data as of the \"Loan State Date\", typically the date the transaction request is being made.",
		usage: "Each transaction type must include one and only one \"Current\" SubjectLoan instance.",
		loanRoleType: "SubjectLoan",
		applicableTo: ["Closed Loan", "In Process", "Projected Disclosure"],
		lifecycleNote: "Always represents the present moment — the snapshot at the time the MCD transaction request is submitted.",
		cardinality: "Exactly one (mandatory)",
	},
	{
		id: "AtClosing", sortOrder: 4, label: "At Closing", xmlValue: "AtClosing",
		color: "#1565c0", borderColor: "#0d47a1", textOnColor: "#fff",
		description: "A snapshot of the loan data at the completion of the closing process. This is sometimes referred to as \"original\". Used only on a RelatedLoan for refinance transactions.",
		usage: "Required only for refinance transactions. Provides data about the original loan being refinanced, as of its closing.",
		loanRoleType: "RelatedLoan",
		applicableTo: ["Closed Loan (Refi)", "In Process (Refi)", "Projected Disclosure (Refi)"],
		lifecycleNote: "Applies exclusively to the previous (related) loan on refinance transactions — capturing its state at original closing.",
		cardinality: "At least one (refinance only)",
	},
];

const LOAN_ROLE_TYPES = [
	{ id: "SubjectLoan", label: "Subject Loan", xmlValue: "SubjectLoan", description: "The loan transaction currently in progress. This is the loan being originated, disclosed, or examined.", stateTypes: ["Current", "AtDisclosure", "AtProjectedDisclosure"] },
	{ id: "RelatedLoan", label: "Related Loan", xmlValue: "RelatedLoan", description: "The previous loan on a refinance transaction. Describes the original loan being refinanced.", stateTypes: ["AtClosing"] },
];

const TRANSACTION_TYPES = [
	{ id: "closedLoan", label: "Closed Loan", description: "Supports a loan examination after a loan has closed. Captures the final state of the loan along with the complete disclosure history.", subjectStates: ["Current", "AtDisclosure"], relatedStates: ["AtClosing"], relatedNote: "Only for refinance transactions" },
	{ id: "inProcess", label: "In Process", description: "Supports a proactive examination of a loan at any point during the loan origination process — before or after closing.", subjectStates: ["Current", "AtDisclosure"], relatedStates: ["AtClosing"], relatedNote: "Only for refinance transactions" },
	{ id: "projectedDisclosure", label: "Projected Disclosure", description: "Supports a transaction to \"preview\" a disclosure that has been created prior to delivery to the customer. This preview supports review by a compliance vendor.", subjectStates: ["Current", "AtDisclosure", "AtProjectedDisclosure"], relatedStates: ["AtClosing"], relatedNote: "Only for refinance transactions" },
];

const GUIDING_PRINCIPLES = [
	{ num: 1, rule: "Always send one and only one LOAN with LoanRoleType=\"SubjectLoan\" and LoanStateType=\"Current\"", stateRef: "Current" },
	{ num: 2, rule: "Send a LOAN with LoanRoleType=\"SubjectLoan\" and LoanStateType=\"AtDisclosure\" for each LE or CD disclosure that has been disclosed to the borrower", stateRef: "AtDisclosure" },
	{ num: 3, rule: "Send at least one LOAN with LoanRoleType=\"RelatedLoan\" and LoanStateType=\"AtClosing\" when the Subject loan transaction is a refinance", stateRef: "AtClosing" },
	{ num: 4, rule: "Send a LOAN with LoanRoleType=\"SubjectLoan\" and LoanStateType=\"AtProjectedDisclosure\" only for a Projected Disclosure transaction request", stateRef: "AtProjectedDisclosure" },
];

/*
 * Timeline scenarios — each arrow has:
 *   slot: integer 0..N, evenly spaced
 *   stateId, label (short), event (short), filled, isCurrent, isProjected
 * Milestones reference slot indices to align with arrows
 */
const SCENARIOS = {
	closedLoan: {
		id: "closedLoan", title: "Closed Loan Request", txType: "Closed Loan",
		description: "A Closed Loan Request occurs after the loan has been closed. The transaction captures the final state of the loan along with the full disclosure history.",
		slots: 8,
		currentSlot: 7,
		milestones: [
			{ label: "Application", slot: 0 },
			{ label: "Closing", slot: 6 },
			{ label: "Post-Consummation", slot: 7 },
		],
		arrows: [
			{ slot: 0, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial LE", filled: true },
			{ slot: 1, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised LE", filled: true },
			{ slot: 2, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial CD", filled: true },
			{ slot: 3, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 4, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 5, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 6, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 7, stateId: "Current", label: "Current", event: "", filled: true, isCurrent: true },
		],
		elapsedEnd: 7,
		requirements: [
			{ role: "SubjectLoan", state: "Current", stateId: "Current", desc: "One snapshot of the data as of the time of the Closed Loan Request submittal.", count: "1" },
			{ role: "SubjectLoan", state: "At Disclosure", stateId: "AtDisclosure", desc: "A snapshot of data for each LE or CD disclosure sent to the borrower.", count: "Many" },
		],
	},
	inProcessPre: {
		id: "inProcessPre", title: "In Process Request — Prior to Closing", txType: "In Process",
		description: "An In Process Request prior to closing. Grey arrows represent future disclosure events that have not yet occurred.",
		slots: 7,
		currentSlot: 2,
		milestones: [
			{ label: "Application", slot: 0 },
			{ label: "Closing", slot: 5 },
			{ label: "Post-Consummation", slot: 6 },
		],
		arrows: [
			{ slot: 0, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial LE", filled: true },
			{ slot: 1, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised LE", filled: true },
			{ slot: 2, stateId: "Current", label: "Current", event: "", filled: true, isCurrent: true },
			{ slot: 3, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
			{ slot: 4, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
			{ slot: 5, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
			{ slot: 6, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
		],
		elapsedEnd: 2,
		requirements: [
			{ role: "SubjectLoan", state: "Current", stateId: "Current", desc: "The snapshot of data as of the time of the In Process Request submittal.", count: "1" },
			{ role: "SubjectLoan", state: "At Disclosure", stateId: "AtDisclosure", desc: "The snapshot of data for each disclosure already sent to the borrower.", count: "Many" },
		],
	},
	inProcessPost: {
		id: "inProcessPost", title: "In Process Request — After Closing", txType: "In Process",
		description: "An In Process Request after loan closing. All disclosure events have already occurred.",
		slots: 8,
		currentSlot: 7,
		milestones: [
			{ label: "Application", slot: 0 },
			{ label: "Closing", slot: 5 },
			{ label: "Post-Consummation", slot: 7 },
		],
		arrows: [
			{ slot: 0, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial LE", filled: true },
			{ slot: 1, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised LE", filled: true },
			{ slot: 2, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial CD", filled: true },
			{ slot: 3, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 4, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 5, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 6, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 7, stateId: "Current", label: "Current", event: "", filled: true, isCurrent: true },
		],
		elapsedEnd: 7,
		requirements: [
			{ role: "SubjectLoan", state: "Current", stateId: "Current", desc: "The snapshot of data as of the time of the In Process Request submittal.", count: "1" },
			{ role: "SubjectLoan", state: "At Disclosure", stateId: "AtDisclosure", desc: "The snapshot of data for each disclosure sent to the borrower.", count: "Many" },
		],
	},
	projectedPre: {
		id: "projectedPre", title: "Projected Disclosure — Prior to Closing", txType: "Projected Disclosure",
		description: "A Projected Disclosure Request before closing. The orange arrow represents the projected (future) disclosure being previewed with a compliance vendor.",
		slots: 8,
		currentSlot: 3,
		milestones: [
			{ label: "Application", slot: 0 },
			{ label: "Closing", slot: 6 },
			{ label: "Post-Consummation", slot: 7 },
		],
		arrows: [
			{ slot: 0, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial LE", filled: true },
			{ slot: 1, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised LE", filled: true },
			{ slot: 2, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial CD", filled: true },
			{ slot: 3, stateId: "Current", label: "Current", event: "", filled: true, isCurrent: true },
			{ slot: 4, stateId: "AtProjectedDisclosure", label: "At Projected", event: "(Projected) Rev. CD", filled: true, isProjected: true },
			{ slot: 5, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
			{ slot: 6, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
			{ slot: 7, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: false },
		],
		elapsedEnd: 3,
		requirements: [
			{ role: "SubjectLoan", state: "Current", stateId: "Current", desc: "The snapshot of data as of the time of the Projected Disclosure Request submittal.", count: "1" },
			{ role: "SubjectLoan", state: "At Disclosure", stateId: "AtDisclosure", desc: "The snapshot of data for each disclosure already sent to the borrower.", count: "Many" },
			{ role: "SubjectLoan", state: "At Projected Disclosure", stateId: "AtProjectedDisclosure", desc: "The snapshot of data for the disclosure being reviewed/previewed.", count: "1" },
		],
	},
	projectedPost: {
		id: "projectedPost", title: "Projected Disclosure — After Closing", txType: "Projected Disclosure",
		description: "A Projected Disclosure Request after closing. The projected disclosure is placed at the future post-consummation event.",
		slots: 8,
		currentSlot: 6,
		milestones: [
			{ label: "Application", slot: 0 },
			{ label: "Closing", slot: 5 },
			{ label: "Post-Consummation", slot: 7 },
		],
		arrows: [
			{ slot: 0, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial LE", filled: true },
			{ slot: 1, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised LE", filled: true },
			{ slot: 2, stateId: "AtDisclosure", label: "At Disclosure", event: "Initial CD", filled: true },
			{ slot: 3, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 4, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 5, stateId: "AtDisclosure", label: "At Disclosure", event: "Revised CD", filled: true },
			{ slot: 6, stateId: "Current", label: "Current", event: "", filled: true, isCurrent: true },
			{ slot: 7, stateId: "AtProjectedDisclosure", label: "At Projected", event: "(Projected) Rev. CD", filled: true, isProjected: true },
		],
		elapsedEnd: 6,
		requirements: [
			{ role: "SubjectLoan", state: "Current", stateId: "Current", desc: "The snapshot of data as of the time of the Projected Disclosure Request submittal.", count: "1" },
			{ role: "SubjectLoan", state: "At Disclosure", stateId: "AtDisclosure", desc: "The snapshot of data for each disclosure sent to the borrower.", count: "Many" },
			{ role: "SubjectLoan", state: "At Projected Disclosure", stateId: "AtProjectedDisclosure", desc: "The snapshot of data for the disclosure being reviewed.", count: "1" },
		],
	},
};

/* ═══════════════════════════════════════════════════════════════
   COMPONENTS
   ═══════════════════════════════════════════════════════════════ */

function getStateObj(id) { return LOAN_STATE_TYPES.find(s => s.id === id) || LOAN_STATE_TYPES[0]; }

function StateBadge({ stateId, label, small, style: extra }) {
	const s = LOAN_STATE_TYPES.find(st => st.id === stateId || st.label === stateId || st.label === label);
	return (
		<span style={{ display: "inline-block", padding: small ? "2px 8px" : "4px 12px", borderRadius: 4, backgroundColor: s ? s.color : "#666", color: "#fff", fontSize: small ? 10.5 : 12, fontWeight: 700, fontFamily: "'IBM Plex Mono', monospace", letterSpacing: "0.02em", whiteSpace: "nowrap", ...extra }}>
			{label || (s ? s.label : stateId)}
		</span>
	);
}

function RoleBadge({ role, small }) {
	const isSub = role === "SubjectLoan" || role === "Subject Loan";
	return (
		<span style={{ display: "inline-block", padding: small ? "2px 8px" : "3px 10px", borderRadius: 4, backgroundColor: isSub ? "#37474f" : "#5d4037", color: "#fff", fontSize: small ? 10 : 11, fontWeight: 600, fontFamily: "'IBM Plex Mono', monospace" }}>
			{isSub ? "SubjectLoan" : "RelatedLoan"}
		</span>
	);
}

/* ─── Redesigned SVG Timeline ──────────────────────────────── */

function TimelineSVG({ scenario, highlightState }) {
	const [hoveredIdx, setHoveredIdx] = useState(null);

	// Layout constants — generous spacing
	const slotCount = scenario.slots;
	const slotW = 120;              // width per slot
	const padL = 60;
	const padR = 60;
	const svgW = padL + slotCount * slotW + padR;
	const svgH = 340;

	// Vertical zones
	const stateTextY = 18;          // state label row top
	const arrowTop = 42;            // arrow body top
	const arrowH = 80;              // arrow total height
	const eventTextY = arrowTop + arrowH + 16;  // event label
	const timelineY = arrowTop + arrowH + 52;   // horizontal axis
	const milestoneY = timelineY + 22;
	const currentDateY = timelineY + 46;

	// Arrow geometry
	const arrowBodyW = 50;
	const arrowHeadW = 80;
	const headH = arrowH * 0.32;
	const bodyH = arrowH - headH;

	const slotX = (slot) => padL + slot * slotW + slotW / 2;

	// Arrow path as clean vector
	function arrowPath(cx, top, w, bw, h, bh) {
		const hh = h - bh;
		return [
			`M${cx - bw / 2},${top}`,
			`L${cx + bw / 2},${top}`,
			`L${cx + bw / 2},${top + bh}`,
			`L${cx + w / 2},${top + bh}`,
			`L${cx},${top + h}`,
			`L${cx - w / 2},${top + bh}`,
			`L${cx - bw / 2},${top + bh}`,
			`Z`
		].join(" ");
	}

	// Elapsed time arrow extent
	const elapsedEndX = slotX(scenario.elapsedEnd) + slotW * 0.3;
	const timelineStartX = padL - 20;
	const timelineEndX = svgW - padR + 20;

	return (
		<svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: "100%", display: "block" }}>
			<defs>
				<marker id="blueTip" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
					<polygon points="0 0,10 3.5,0 7" fill="#1565c0" />
				</marker>
				{/* Drop shadow for hovered arrows */}
				<filter id="arrowShadow" x="-20%" y="-20%" width="140%" height="140%">
					<feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#000" floodOpacity="0.35" />
				</filter>
			</defs>

			{/* ── Elapsed time arrow (red) ── */}
			<line
				x1={timelineStartX + 10} y1={arrowTop - 14}
				x2={elapsedEndX - 6} y2={arrowTop - 14}
				stroke="#c62828" strokeWidth="3.5" strokeLinecap="round"
			/>
			<polygon
				points={`${elapsedEndX},${arrowTop - 14} ${elapsedEndX - 10},${arrowTop - 19} ${elapsedEndX - 10},${arrowTop - 9}`}
				fill="#c62828"
			/>

			{/* ── Main timeline axis (blue) ── */}
			<line
				x1={timelineStartX} y1={timelineY}
				x2={timelineEndX - 10} y2={timelineY}
				stroke="#1565c0" strokeWidth="2.5"
				markerEnd="url(#blueTip)"
			/>

			{/* ── Milestone markers ── */}
			{scenario.milestones.map((m, i) => {
				const mx = slotX(m.slot);
				return (
					<g key={`ms-${i}`}>
						<line x1={mx} y1={timelineY - 6} x2={mx} y2={timelineY + 6} stroke="#2e7d32" strokeWidth="2.5" />
						<circle cx={mx} cy={timelineY} r="4" fill="#fff" stroke="#2e7d32" strokeWidth="2" />
						<text
							x={mx} y={milestoneY}
							textAnchor="middle" fill="#2e7d32"
							fontSize="11.5" fontWeight="700" fontStyle="italic"
							fontFamily="'IBM Plex Sans', sans-serif"
						>
							{m.label}
						</text>
					</g>
				);
			})}

			{/* ── Current date indicator ── */}
			{(() => {
				const cdx = slotX(scenario.currentSlot);
				return (
					<g>
						<line x1={cdx} y1={timelineY + 10} x2={cdx} y2={currentDateY - 10} stroke="#c62828" strokeWidth="2.5" />
						<polygon
							points={`${cdx},${currentDateY - 4} ${cdx - 7},${currentDateY + 6} ${cdx + 7},${currentDateY + 6}`}
							fill="#c62828"
						/>
						<text
							x={cdx} y={currentDateY + 22}
							textAnchor="middle" fill="#c62828"
							fontSize="12" fontWeight="700" fontStyle="italic"
							fontFamily="'IBM Plex Sans', sans-serif"
						>
							Current Date
						</text>
					</g>
				);
			})()}

			{/* ── Arrows ── */}
			{scenario.arrows.map((a, i) => {
				const cx = slotX(a.slot);
				const so = getStateObj(a.stateId);
				const isHL = hoveredIdx === i || (highlightState && (
					(a.isCurrent && highlightState === "Current") ||
					(a.isProjected && highlightState === "AtProjectedDisclosure") ||
					(!a.isCurrent && !a.isProjected && a.stateId === highlightState)
				));

				let fill, stroke;
				if (!a.filled) {
					fill = "#c8c8c8"; stroke = "#aaa";
				} else if (a.isCurrent) {
					fill = getStateObj("Current").color;
					stroke = getStateObj("Current").borderColor;
				} else if (a.isProjected) {
					fill = getStateObj("AtProjectedDisclosure").color;
					stroke = getStateObj("AtProjectedDisclosure").borderColor;
				} else {
					fill = so.color; stroke = so.borderColor;
				}

				const opacity = a.filled ? 1 : 0.45;
				const d = arrowPath(cx, arrowTop, arrowHeadW, arrowBodyW, arrowH, bodyH);
				const scale = isHL ? 1.08 : 1;

				return (
					<g
						key={i}
						style={{ cursor: "pointer" }}
						transform={`translate(${cx},${arrowTop + arrowH / 2}) scale(${scale}) translate(${-cx},${-arrowTop - arrowH / 2})`}
						onMouseEnter={() => setHoveredIdx(i)}
						onMouseLeave={() => setHoveredIdx(null)}
					>
						{/* Arrow shape */}
						<path
							d={d}
							fill={fill}
							stroke={isHL ? "#fff" : stroke}
							strokeWidth={isHL ? 2.5 : 1.5}
							strokeLinejoin="round"
							opacity={opacity}
							filter={isHL ? "url(#arrowShadow)" : undefined}
						/>

						{/* State label INSIDE arrow — two lines for long names */}
						{a.label.length <= 10 ? (
							<text
								x={cx} y={arrowTop + bodyH / 2 + 4}
								textAnchor="middle"
								fill={a.filled ? "#fff" : "#888"}
								fontSize="11" fontWeight="700"
								fontFamily="'IBM Plex Sans', sans-serif"
								opacity={opacity}
							>
								{a.label}
							</text>
						) : (
							<>
								<text
									x={cx} y={arrowTop + bodyH / 2 - 4}
									textAnchor="middle"
									fill={a.filled ? "#fff" : "#888"}
									fontSize="10.5" fontWeight="700"
									fontFamily="'IBM Plex Sans', sans-serif"
									opacity={opacity}
								>
									{a.label.split(" ").slice(0, -1).join(" ")}
								</text>
								<text
									x={cx} y={arrowTop + bodyH / 2 + 10}
									textAnchor="middle"
									fill={a.filled ? "#fff" : "#888"}
									fontSize="10.5" fontWeight="700"
									fontFamily="'IBM Plex Sans', sans-serif"
									opacity={opacity}
								>
									{a.label.split(" ").slice(-1)[0]}
								</text>
							</>
						)}

						{/* Connector line to timeline */}
						<line
							x1={cx} y1={arrowTop + arrowH + 2}
							x2={cx} y2={timelineY - 8}
							stroke={a.filled ? "#999" : "#ccc"}
							strokeWidth="1"
							strokeDasharray={a.filled ? "none" : "4,3"}
							opacity={0.5}
						/>

						{/* Event label below arrow, above timeline */}
						{a.event && (
							<text
								x={cx} y={eventTextY}
								textAnchor="middle"
								fill={a.filled ? "#3a4a5a" : "#aaa"}
								fontSize="10" fontWeight="500"
								fontFamily="'IBM Plex Sans', sans-serif"
								fontStyle={!a.filled ? "italic" : "normal"}
							>
								{a.event}
							</text>
						)}
					</g>
				);
			})}

			{/* ── Future legend ── */}
			{scenario.arrows.some(a => !a.filled) && (
				<g>
					<rect x={svgW - 270} y={svgH - 28} width="14" height="14" fill="#c8c8c8" opacity="0.45" rx="2" />
					<text x={svgW - 250} y={svgH - 16} fill="#888" fontSize="11" fontFamily="'IBM Plex Sans', sans-serif">
						Grey = future event (not yet occurred)
					</text>
				</g>
			)}
		</svg>
	);
}

/* ─── Navigation ──────────────────────────────────────────── */

const NAV_ITEMS = [
	{ id: "overview", label: "MCD Overview", icon: "📋" },
	{ id: "lifecycle", label: "Loan Lifecycle", icon: "🔄" },
	{ id: "states", label: "Loan State Types", icon: "📊" },
	{ id: "roles", label: "Loan Role Types", icon: "🏷️" },
	{ id: "transactions", label: "Transaction Requests", icon: "📦" },
	{ id: "principles", label: "Guiding Principles", icon: "📐" },
	{ id: "scenarios", label: "Timeline Scenarios", icon: "📈" },
];

/* ═══════════════════════════════════════════════════════════════
   MAIN
   ═══════════════════════════════════════════════════════════════ */

export default function MCDLoanStates() {
	const [activeNav, setActiveNav] = useState("scenarios");
	const [activeScenario, setActiveScenario] = useState("closedLoan");
	const [highlightState, setHighlightState] = useState(null);
	const [expandedState, setExpandedState] = useState(null);
	const scenario = SCENARIOS[activeScenario];

	const scenarioTabs = [
		{ key: "closedLoan", label: "Closed Loan" },
		{ key: "inProcessPre", label: "In Process (Pre-Close)" },
		{ key: "inProcessPost", label: "In Process (Post-Close)" },
		{ key: "projectedPre", label: "Projected (Pre-Close)" },
		{ key: "projectedPost", label: "Projected (Post-Close)" },
	];

	const css = {
		card: { background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: "22px 26px", marginBottom: 18 },
		sectionTitle: { margin: "0 0 16px", fontSize: 18, fontWeight: 700, color: "#fff", letterSpacing: "-0.01em" },
		subTitle: { margin: "0 0 12px", fontSize: 14, fontWeight: 700, color: "#8fa8c0", letterSpacing: "0.04em", textTransform: "uppercase" },
		text: { fontSize: 13.5, color: "#a0b4c8", lineHeight: 1.65 },
	};

	const renderContent = () => {
		switch (activeNav) {
		case "overview":
			return (<div>
				<h2 style={css.sectionTitle}>What is MCD?</h2>
				<div style={css.card}>
					<p style={css.text}>MCD is an industry standard loan data file based on the MISMO Version 3.6 XML Reference Model. It was created to enable automated compliance testing for both regulators and mortgage lenders throughout the loan origination process.</p>
					<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 18 }}>
						<div style={{ ...css.card, margin: 0, background: "rgba(21,101,192,0.08)", border: "1px solid rgba(21,101,192,0.2)" }}>
							<div style={{ fontSize: 13, fontWeight: 700, color: "#7bb3e0", marginBottom: 6 }}>For Regulators</div>
							<p style={{ ...css.text, fontSize: 12.5, margin: 0 }}>Used with compliance vendors to perform automated compliance testing of closed loans as part of the loan portfolio review portion of a mortgage compliance exam.</p>
						</div>
						<div style={{ ...css.card, margin: 0, background: "rgba(46,125,50,0.08)", border: "1px solid rgba(46,125,50,0.2)" }}>
							<div style={{ fontSize: 13, fontWeight: 700, color: "#81c784", marginBottom: 6 }}>For Mortgage Lenders</div>
							<p style={{ ...css.text, fontSize: 12.5, margin: 0 }}>Used with compliance vendors to perform automated compliance testing of loans throughout the origination process, including at Disclosure and at Closing.</p>
						</div>
					</div>
				</div>
				<h3 style={css.subTitle}>Key Characteristics</h3>
				<div style={css.card}>
					<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
						{[
							{ t: "Extensible & Versioned", d: "Built on MISMO v3.6 XML Reference Model with schema extension support." },
							{ t: "XML Schema Validation", d: "Leverages validation and data typing controls for enhanced data quality." },
							{ t: "Vendor Agnostic", d: "Designed to work with any compliance vendor — not tied to a specific platform." },
							{ t: "Federal Focus", d: "Focuses on support for federal regulations (TRID-applicable loans)." },
							{ t: "Evolving Standard", d: "Will continue to evolve and grow over time as regulatory needs change." },
							{ t: "MISMO Alignment", d: "Uses the same data terms used in other agency reporting across the mortgage lifecycle." },
						].map((item, i) => (
							<div key={i} style={{ padding: "10px 14px", background: "rgba(255,255,255,0.02)", borderRadius: 6, border: "1px solid rgba(255,255,255,0.04)" }}>
								<div style={{ fontSize: 12, fontWeight: 700, color: "#c0d4e8", marginBottom: 4 }}>{item.t}</div>
								<div style={{ fontSize: 11.5, color: "#8a9cb0", lineHeight: 1.5 }}>{item.d}</div>
							</div>
						))}
					</div>
				</div>
				<h3 style={css.subTitle}>Out of Scope</h3>
				<div style={css.card}>
					<div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
						{["Payment Option ARMs", "Reverse Mortgages", "Negative Amortization Loans", "Non-TRID Loans/Lines", "Home Equity Lines of Credit", "Business Purpose Loans", "State-Specific Regulatory Requirements"].map((item, i) => (
							<span key={i} style={{ padding: "4px 12px", borderRadius: 4, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", fontSize: 11.5, color: "#7a8a9a" }}>{item}</span>
						))}
					</div>
				</div>
				<h3 style={css.subTitle}>How Was MCD Created?</h3>
				<div style={css.card}>
					<p style={css.text}>The MCD specification is a conversion of the fixed-format Loan Examination File (LEF) to the XML schema-based MISMO Reference Model v3.6 with additional data. During this conversion, some data structures were flattened, others made more relational, or refactored. The specification includes conditionality details, implementation notes, and guidance on bridging the legacy LEF view into the new MISMO structure.</p>
				</div>
			</div>);

		case "lifecycle":
			return (<div>
				<h2 style={css.sectionTitle}>Loan Origination Lifecycle</h2>
				<p style={{ ...css.text, marginBottom: 20 }}>The MCD captures loan data at different points during the origination and closing process. Below are the key phases in chronological order.</p>
				<div style={{ ...css.card, padding: "30px 26px 20px" }}>
					<div style={{ position: "relative", marginLeft: 20, borderLeft: "3px solid rgba(21,101,192,0.3)", paddingLeft: 30 }}>
						{LIFECYCLE_PHASES.map((phase, i) => (
							<div key={phase.id} style={{ marginBottom: i < LIFECYCLE_PHASES.length - 1 ? 24 : 0, position: "relative" }}>
								<div style={{ position: "absolute", left: -42, top: 2, width: 22, height: 22, borderRadius: "50%", background: "#1565c0", border: "3px solid #0d2137", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: "#fff" }}>{phase.order}</div>
								<div style={{ fontSize: 14, fontWeight: 700, color: "#e0eaf4", marginBottom: 4 }}>{phase.label}</div>
								<div style={{ fontSize: 12.5, color: "#8a9cb0", lineHeight: 1.5 }}>{phase.description}</div>
							</div>
						))}
					</div>
				</div>
				<h3 style={{ ...css.subTitle, marginTop: 8 }}>State Applicability by Phase</h3>
				<div style={css.card}>
					<table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
						<thead><tr style={{ borderBottom: "2px solid rgba(255,255,255,0.1)" }}>
							<th style={{ textAlign: "left", padding: "8px 12px", color: "#8fa8c0", fontWeight: 600 }}>Lifecycle Phase</th>
							{LOAN_STATE_TYPES.map(s => (<th key={s.id} style={{ textAlign: "center", padding: "8px 6px", color: "#8fa8c0", fontWeight: 600, fontSize: 11 }}>{s.label}</th>))}
						</tr></thead>
						<tbody>
							{LIFECYCLE_PHASES.map((phase, pi) => (
								<tr key={phase.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
									<td style={{ padding: "8px 12px", color: "#c0d4e8", fontWeight: 500 }}>{phase.label}</td>
									{LOAN_STATE_TYPES.map(s => {
										let ok = false;
										if (s.id === "AtDisclosure" && pi >= 1) ok = true;
										if (s.id === "AtProjectedDisclosure" && pi >= 1 && pi <= 6) ok = true;
										if (s.id === "Current") ok = true;
										if (s.id === "AtClosing" && pi === 5) ok = true;
										return (<td key={s.id} style={{ textAlign: "center", padding: "8px 6px" }}>{ok ? <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", backgroundColor: s.color, opacity: 0.8 }} /> : <span style={{ color: "#3a4a5a" }}>—</span>}</td>);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>);

		case "states":
			return (<div>
				<h2 style={css.sectionTitle}>LoanStateType — Complete Reference</h2>
				<p style={{ ...css.text, marginBottom: 20 }}>All four LoanStateType values sorted by chronological occurrence in the loan lifecycle. Click a state to expand details.</p>
				{LOAN_STATE_TYPES.map((s) => (
					<div key={s.id} style={{ ...css.card, borderLeft: `4px solid ${s.color}`, background: expandedState === s.id ? "rgba(255,255,255,0.06)" : css.card.background, cursor: "pointer", transition: "all 0.2s ease" }}
						onClick={() => setExpandedState(expandedState === s.id ? null : s.id)}
						onMouseEnter={() => setHighlightState(s.id)} onMouseLeave={() => setHighlightState(null)}>
						<div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10, flexWrap: "wrap" }}>
							<span style={{ width: 28, height: 28, borderRadius: 6, background: s.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 800 }}>{s.sortOrder}</span>
							<StateBadge stateId={s.id} />
							<RoleBadge role={s.loanRoleType} small />
							<span style={{ fontSize: 11, color: "#6a7a8a", fontFamily: "'IBM Plex Mono', monospace" }}>Cardinality: {s.cardinality}</span>
							<span style={{ marginLeft: "auto", fontSize: 11, color: "#5a6a7a" }}>{expandedState === s.id ? "▾" : "▸"}</span>
						</div>
						<p style={{ ...css.text, margin: "0 0 8px" }}>{s.description}</p>
						{expandedState === s.id && (
							<div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
								<div style={{ marginBottom: 12 }}>
									<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>XML Value</div>
									<code style={{ fontSize: 13, color: "#7bb3e0", fontFamily: "'IBM Plex Mono', monospace", background: "rgba(21,101,192,0.1)", padding: "2px 8px", borderRadius: 3 }}>LoanStateType="{s.xmlValue}"</code>
								</div>
								<div style={{ marginBottom: 12 }}>
									<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>Usage</div>
									<p style={{ ...css.text, margin: 0, fontSize: 12.5 }}>{s.usage}</p>
								</div>
								<div style={{ marginBottom: 12 }}>
									<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>Lifecycle Note</div>
									<p style={{ ...css.text, margin: 0, fontSize: 12.5 }}>{s.lifecycleNote}</p>
								</div>
								<div>
									<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>Applicable Transaction Types</div>
									<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
										{s.applicableTo.map((t, j) => (<span key={j} style={{ padding: "3px 10px", borderRadius: 4, fontSize: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#b0c4d8" }}>{t}</span>))}
									</div>
								</div>
							</div>
						)}
					</div>
				))}
			</div>);

		case "roles":
			return (<div>
				<h2 style={css.sectionTitle}>LoanRoleType — Complete Reference</h2>
				<p style={{ ...css.text, marginBottom: 20 }}>Each LOAN instance is identified with a LoanRoleType attribute specifying whether it describes the Subject Loan or the Related Loan.</p>
				{LOAN_ROLE_TYPES.map((r) => (
					<div key={r.id} style={{ ...css.card, borderLeft: `4px solid ${r.id === "SubjectLoan" ? "#37474f" : "#5d4037"}` }}>
						<div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
							<RoleBadge role={r.id} />
							<code style={{ fontSize: 12, color: "#7bb3e0", fontFamily: "'IBM Plex Mono', monospace" }}>LoanRoleType="{r.xmlValue}"</code>
						</div>
						<p style={{ ...css.text, margin: "0 0 14px" }}>{r.description}</p>
						<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>Associated LoanStateTypes</div>
						<div style={{ display: "flex", gap: 8 }}>{r.stateTypes.map(st => <StateBadge key={st} stateId={st} small />)}</div>
					</div>
				))}
				<h3 style={{ ...css.subTitle, marginTop: 8 }}>Additional Values (Sorting Only)</h3>
				<div style={css.card}><p style={{ ...css.text, margin: 0 }}>The MCD specification also includes "Not Applicable" and "ZNot Applicable" values for data points not specific to a Loan State Type (e.g., subject property details, party descriptions). These exist solely for sorting purposes.</p></div>
			</div>);

		case "transactions":
			return (<div>
				<h2 style={css.sectionTitle}>Transaction Request Types</h2>
				<p style={{ ...css.text, marginBottom: 20 }}>The MCD specification supports three specific request types. Data requirements are generally the same across types — follow conditionality details for each situation.</p>
				{TRANSACTION_TYPES.map((tx, i) => (
					<div key={tx.id} style={{ ...css.card, borderLeft: `4px solid ${["#1565c0", "#2e7d32", "#d84315"][i]}` }}>
						<div style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 8 }}>{tx.label}</div>
						<p style={{ ...css.text, margin: "0 0 16px" }}>{tx.description}</p>
						<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>Required SubjectLoan Instances</div>
						<div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
							{tx.subjectStates.map(st => (<div key={st} style={{ display: "flex", alignItems: "center", gap: 6 }}><StateBadge stateId={st} small /><span style={{ fontSize: 11, color: "#7a8a9a" }}>{st === "Current" ? "(exactly 1)" : st === "AtDisclosure" ? "(one per disclosure)" : "(1, if applicable)"}</span></div>))}
						</div>
						<div style={{ fontSize: 11, fontWeight: 700, color: "#8fa8c0", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>RelatedLoan Instances</div>
						<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
							{tx.relatedStates.map(st => <StateBadge key={st} stateId={st} small />)}
							<span style={{ fontSize: 11, color: "#7a8a9a", fontStyle: "italic" }}>{tx.relatedNote}</span>
						</div>
					</div>
				))}
			</div>);

		case "principles":
			return (<div>
				<h2 style={css.sectionTitle}>Guiding Principles for LOAN Instances</h2>
				<p style={{ ...css.text, marginBottom: 20 }}>The following rules govern which LOAN instances must be included in each MCD transaction request.</p>
				{GUIDING_PRINCIPLES.map((p) => {
					const so = getStateObj(p.stateRef);
					return (<div key={p.num} style={{ ...css.card, borderLeft: `4px solid ${so.color}`, display: "flex", gap: 16, alignItems: "flex-start" }}>
						<span style={{ flexShrink: 0, width: 36, height: 36, borderRadius: 8, background: so.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 800 }}>{p.num}</span>
						<div style={{ flex: 1 }}>
							<code style={{ display: "block", fontSize: 12.5, color: "#d0dae6", lineHeight: 1.6, fontFamily: "'IBM Plex Mono', monospace" }}>{p.rule}</code>
							<div style={{ marginTop: 8 }}><StateBadge stateId={p.stateRef} small /></div>
						</div>
					</div>);
				})}
			</div>);

		case "scenarios":
			return (<div>
				<h2 style={css.sectionTitle}>Timeline Scenarios</h2>
				<p style={{ ...css.text, marginBottom: 16 }}>Select a scenario to visualize how LOAN instances map to the loan origination timeline. Hover over requirement rows to highlight corresponding arrows.</p>

				{/* Scenario tabs */}
				<div style={{ display: "flex", gap: 4, marginBottom: 2, overflowX: "auto", paddingBottom: 2 }}>
					{scenarioTabs.map(t => (<button key={t.key} onClick={() => setActiveScenario(t.key)} style={{ padding: "9px 16px", borderRadius: "7px 7px 0 0", border: activeScenario === t.key ? "1px solid rgba(255,255,255,0.15)" : "1px solid transparent", borderBottom: "none", background: activeScenario === t.key ? "rgba(255,255,255,0.08)" : "transparent", color: activeScenario === t.key ? "#fff" : "#5a7090", fontSize: 12.5, fontWeight: activeScenario === t.key ? 700 : 500, cursor: "pointer", whiteSpace: "nowrap", transition: "all 0.15s ease" }}>{t.label}</button>))}
				</div>

				{/* Timeline card */}
				<div style={{ background: "rgba(255,255,255,0.95)", borderRadius: "0 8px 8px 8px", padding: "22px 20px 14px", border: "1px solid rgba(255,255,255,0.15)", boxShadow: "0 8px 32px rgba(0,0,0,0.3)", marginBottom: 18 }}>
					<div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
						<div style={{ fontSize: 16, fontWeight: 700, color: "#1a2a3a" }}>{scenario.title}</div>
						<div style={{ padding: "2px 10px", borderRadius: 3, background: "#e3f2fd", fontSize: 11, fontWeight: 600, color: "#1565c0" }}>
							{scenario.txType}
						</div>
					</div>
					<p style={{ fontSize: 13, color: "#5a6a7a", lineHeight: 1.55, margin: "0 0 14px" }}>
						{scenario.description}
					</p>

					{/* SVG diagram with horizontal scroll for wide diagrams */}
					<div style={{ background: "#fff", border: "2px solid #1565c0", borderRadius: 8, padding: "10px 6px 6px", overflowX: "auto" }}>
						<TimelineSVG scenario={scenario} highlightState={highlightState} />
					</div>
				</div>

				{/* Requirements */}
				<div style={css.card}>
					<h3 style={css.subTitle}>Required LOAN Instances — SubjectLoan</h3>
					{scenario.requirements.map((r, i) => (
						<div key={i} style={{
							display: "flex", gap: 12, alignItems: "center", padding: "10px 14px", marginBottom: 8,
							background: highlightState === r.stateId ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.02)",
							border: "1px solid rgba(255,255,255,0.06)", borderRadius: 6, cursor: "pointer",
							transition: "background 0.15s ease",
						}}
							onMouseEnter={() => setHighlightState(r.stateId)}
							onMouseLeave={() => setHighlightState(null)}
						>
							<RoleBadge role={r.role} small />
							<StateBadge stateId={r.stateId} small />
							<span style={{ fontSize: 11, color: "#6a7a8a", fontWeight: 600, fontFamily: "'IBM Plex Mono', monospace", minWidth: 36 }}>×{r.count}</span>
							<span style={{ fontSize: 12.5, color: "#a0b4c8" }}>{r.desc}</span>
						</div>
					))}
				</div>

				{/* Transaction types quick ref */}
				<div style={css.card}>
					<h3 style={css.subTitle}>Transaction Request Types</h3>
					<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
						{TRANSACTION_TYPES.map((tx, i) => (
							<div key={tx.id} style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8, padding: "14px 16px" }}>
								<div style={{ fontSize: 14, fontWeight: 700, color: "#d0dae6", marginBottom: 8 }}>{tx.label}</div>
								<div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
									{tx.subjectStates.map(st => <StateBadge key={st} stateId={st} small />)}
								</div>
								<div style={{ fontSize: 11, color: "#7a8a9a", lineHeight: 1.4 }}>{tx.description.split(".")[0] + "."}</div>
							</div>
						))}
					</div>
				</div>
			</div>);

		default: return null;
		}
	};

	return (
		<div style={{ minHeight: "100vh", background: "#0b1929", fontFamily: "'IBM Plex Sans', sans-serif", color: "#d0dae6", display: "flex" }}>
			<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />

			{/* Sidebar */}
			<aside style={{ width: 240, minWidth: 240, background: "linear-gradient(180deg, #0d2137 0%, #091a2d 100%)", borderRight: "1px solid rgba(255,255,255,0.06)", position: "sticky", top: 0, height: "100vh", overflowY: "auto", display: "flex", flexDirection: "column" }}>
				<div style={{ padding: "20px 18px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						<div style={{ width: 34, height: 34, borderRadius: 6, background: "linear-gradient(135deg, #1565c0, #c62828)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, color: "#fff", fontFamily: "'IBM Plex Mono', monospace" }}>MCD</div>
						<div><div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>OpenMCD</div><div style={{ fontSize: 10, color: "#5a7090", fontFamily: "'IBM Plex Mono', monospace" }}>Loan State Reference</div></div>
					</div>
				</div>
				<nav style={{ padding: "12px 10px", flex: 1 }}>
					{NAV_ITEMS.map(item => (
						<button key={item.id} onClick={() => setActiveNav(item.id)} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", borderRadius: 6, border: "none", background: activeNav === item.id ? "rgba(21,101,192,0.2)" : "transparent", color: activeNav === item.id ? "#7bb3e0" : "#6a8099", fontSize: 13, fontWeight: activeNav === item.id ? 600 : 400, cursor: "pointer", textAlign: "left", transition: "all 0.15s ease", marginBottom: 2 }}>
							<span style={{ fontSize: 15, width: 22, textAlign: "center" }}>{item.icon}</span>{item.label}
						</button>
					))}
				</nav>
				<div style={{ padding: "14px 18px", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
					<div style={{ fontSize: 10, fontWeight: 700, color: "#5a7090", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>State Color Legend</div>
					{LOAN_STATE_TYPES.map(s => (
						<div key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", cursor: "pointer", opacity: highlightState === s.id ? 1 : 0.7, transition: "opacity 0.15s ease" }} onMouseEnter={() => setHighlightState(s.id)} onMouseLeave={() => setHighlightState(null)}>
							<span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: s.color, flexShrink: 0 }} />
							<span style={{ fontSize: 11, color: "#a0b4c8" }}>{s.label}</span>
						</div>
					))}
					<div style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", opacity: 0.5 }}>
						<span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: "#bbb", flexShrink: 0 }} />
						<span style={{ fontSize: 11, color: "#7a8a9a", fontStyle: "italic" }}>Future (not occurred)</span>
					</div>
				</div>
			</aside>

			{/* Main */}
			<main style={{ flex: 1, minWidth: 0, overflowY: "auto", height: "100vh" }}>
				<div style={{ padding: "28px 36px 48px", maxWidth: 960 }}>
					{renderContent()}
				</div>
			</main>
		</div>
	);
}
