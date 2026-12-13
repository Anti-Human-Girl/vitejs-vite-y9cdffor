"""Build the Oak & Outlay free Subscription & Free-Trial Tracker (sample + blank).

Run: python3 build_tracker.py   -> writes the two .xlsx files next to this script.
Formulas use only functions supported by Excel 2019+, Microsoft 365 and Google Sheets.
"""
from copy import copy
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.comments import Comment
from openpyxl.chart import BarChart, Reference
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.drawing.line import LineProperties

OUT = Path(__file__).resolve().parent
PRODUCT_URL = "https://oakandoutlay.com/products/oak-and-outlay-household-dashboard"

# Brand palette (from the theme's DESIGN.md)
PAPER, INK, MUTED, LINE = "FBF8F3", "2A2420", "5C4F45", "E4DACB"
OAK, EVERGREEN, LINEN, CARD, WHITE = "6F5134", "36412F", "F2EBDF", "FFFDF9", "FFFFFF"
RED_BG, RED_TX = "F6D9D3", "8B2A1D"
GOLD_BG, GOLD_TX = "F7E6B5", "6B4E00"
SOFT = "8A7B6E"

HEAD, BODY = "Georgia", "Arial"


def fill(c):
    return PatternFill("solid", start_color=c, end_color=c)


def font(size=10, color=INK, bold=False, head=False, italic=False, underline=None, strike=False):
    return Font(name=HEAD if head else BODY, size=size, color=color, bold=bold,
                italic=italic, underline=underline, strike=strike)


thin = Side(style="thin", color=LINE)
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
BOTTOM = Border(bottom=thin)
WRAP = Alignment(wrap_text=True, vertical="top")
MID = Alignment(vertical="center")
MID_WRAP = Alignment(vertical="center", wrap_text=True)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)

MONEY = '$#,##0.00'
DATE = 'mmm d, yyyy'

# Subscriptions table geometry
HDR = 6
FIRST, LAST = 7, 106  # 100 rows

CATEGORIES = ["Streaming & TV", "Music & Audio", "News & Reading", "Apps & Software",
              "Cloud Storage", "Gaming", "Fitness & Wellness", "Food & Meal Kits",
              "Shopping Memberships", "Kids & Family", "Home & Security", "Other"]
STATUSES = ["Active", "Free trial", "Paused", "Cancelled"]
# name, monthly factor formula, days between charges, months between charges
FREQS = [("Weekly", "=52/12", 7, 0), ("Every 2 weeks", "=26/12", 14, 0),
         ("Monthly", "=1", 0, 1), ("Every 3 months", "=1/3", 0, 3),
         ("Every 6 months", "=1/6", 0, 6), ("Yearly", "=1/12", 0, 12)]


SAMPLE_ROWS = [
    # name, category, status, cost, how often, next charge (value or formula), cancel by, paid with, notes
    ("Streaming TV (main plan)", "Streaming & TV", "Active", 17.99, "Monthly", "2026-11-08", None, "Visa ending 1234", "Shared with the family"),
    ("Music (family plan)", "Music & Audio", "Active", 16.99, "Monthly", "2026-11-21", None, "Visa ending 1234", None),
    ("Kids reading app", "Kids & Family", "Free trial", 12.99, "Monthly", "=TODAY()+6", "=TODAY()+5", "Visa ending 1234", "Cancel the day before if we don't love it"),
    ("Cloud photo storage", "Cloud Storage", "Active", 9.99, "Monthly", "2026-12-02", None, "Mastercard ending 5678", "2 TB plan"),
    ("Meal kit delivery", "Food & Meal Kits", "Free trial", 69.95, "Weekly", "=TODAY()+12", None, "Mastercard ending 5678", "First box was free"),
    ("Home security monitoring", "Home & Security", "Active", 24.99, "Monthly", "2026-11-28", None, "Debit ending 9012", None),
    ("Warehouse club membership", "Shopping Memberships", "Active", 65.00, "Yearly", "2026-03-14", None, "Debit ending 9012", "Renews every March"),
    ("Fitness app", "Fitness & Wellness", "Active", 59.99, "Yearly", "2026-01-19", None, "Visa ending 1234", None),
    ("Digital newspaper", "News & Reading", "Active", 4.00, "Weekly", "2026-12-01", None, "Visa ending 1234", None),
    ("Photo editing app", "Apps & Software", "Free trial", 4.99, "Monthly", "=TODAY()+27", None, "Visa ending 1234", None),
    ("Password manager", "Apps & Software", "Active", 35.88, "Yearly", "2026-06-02", None, "Mastercard ending 5678", None),
    ("Online game pass", "Gaming", "Paused", 10.99, "Monthly", "2026-10-05", None, "Visa ending 1234", "Paused until summer"),
    ("Second streaming service", "Streaming & TV", "Cancelled", 11.99, "Monthly", "2026-09-12", None, "Visa ending 1234", "Cancelled in September. Rarely watched"),
    ("Audiobook club", "Music & Audio", "Cancelled", 14.95, "Monthly", "2026-10-30", None, "Mastercard ending 5678", "Cancelled in October"),
]


def paint(ws, rng, color):
    for row in ws[rng]:
        for c in row:
            c.fill = fill(color)


def brand_header(ws, last_col, label, title, subtitle):
    ws.sheet_view.showGridLines = False
    ws.row_dimensions[1].height = 6
    for col in range(1, last_col + 1):
        ws.cell(row=1, column=col).fill = fill(OAK)
    ws.row_dimensions[2].height = 22
    ws.row_dimensions[3].height = 34
    ws.row_dimensions[4].height = 20
    c = ws.cell(row=2, column=2, value=label)
    c.font = font(9, OAK, bold=True)
    c.alignment = Alignment(vertical="bottom")
    c = ws.cell(row=3, column=2, value=title)
    c.font = font(22, INK, head=True)
    c.alignment = Alignment(vertical="center")
    c = ws.cell(row=4, column=2, value=subtitle)
    c.font = font(10, MUTED)
    c.alignment = Alignment(vertical="top")


def build(sample: bool) -> Path:
    wb = Workbook()
    start = wb.active
    start.title = "Start Here"
    dash = wb.create_sheet("Dashboard")
    subs = wb.create_sheet("Subscriptions")
    lists = wb.create_sheet("Lists")
    start.sheet_properties.tabColor = OAK
    dash.sheet_properties.tabColor = EVERGREEN
    subs.sheet_properties.tabColor = OAK
    lists.sheet_properties.tabColor = SOFT

    # ------------------------------------------------------------ Lists
    paint(lists, "A1:J30", PAPER)
    brand_header(lists, 10, "OAK & OUTLAY", "Lists",
                 "Rename any category below and every drop-down updates. Leave the shaded tables as they are.")
    lists.column_dimensions["A"].width = 26
    lists.column_dimensions["B"].width = 3
    lists.column_dimensions["C"].width = 16
    lists.column_dimensions["D"].width = 3
    lists.column_dimensions["E"].width = 18
    lists.column_dimensions["F"].width = 18
    lists.column_dimensions["G"].width = 14
    lists.column_dimensions["H"].width = 16
    # brand_header wrote into column B; move it to A for this sheet
    for r in (2, 3, 4):
        lists.cell(row=r, column=1, value=lists.cell(row=r, column=2).value).font = copy(lists.cell(row=r, column=2).font)
        lists.cell(row=r, column=2, value=None)
    heads = {"A": "Categories (rename freely)", "C": "Status", "E": "How often",
             "F": "Charges per month", "G": "Days apart", "H": "Months apart"}
    # Row 5 holds the table headers; data starts on row 6.
    for col, text in heads.items():
        c = lists[f"{col}5"]
        c.value = text
        c.font = font(9, WHITE, bold=True)
        c.fill = fill(OAK)
        c.alignment = CENTER if col != "A" else MID
    lists.row_dimensions[5].height = 30
    for i, cat in enumerate(CATEGORIES):
        c = lists.cell(row=6 + i, column=1, value=cat)
        c.font = font(10)
        c.fill = fill(WHITE)
        c.border = BOX
    for i, st in enumerate(STATUSES):
        c = lists.cell(row=6 + i, column=3, value=st)
        c.font = font(10)
        c.fill = fill(LINEN)
        c.border = BOX
    for i, (name, factor, days, months) in enumerate(FREQS):
        r = 6 + i
        for col, val, fmt in ((5, name, None), (6, factor, "0.0000"), (7, days, "0"), (8, months, "0")):
            c = lists.cell(row=r, column=col, value=val)
            c.font = font(10)
            c.fill = fill(LINEN)
            c.border = BOX
            if fmt:
                c.number_format = fmt
                c.alignment = Alignment(horizontal="center")
    note = lists.cell(row=13, column=5,
                      value="Weekly costs use 52 weeks ÷ 12 months, and every-2-weeks costs use 26 ÷ 12, so monthly totals stay accurate.")
    note.font = font(9, MUTED, italic=True)
    note.alignment = WRAP
    lists.merge_cells("E13:H15")

    # Ranges on the Lists tab
    cat_rng, status_rng = "Lists!$A$6:$A$17", "Lists!$C$6:$C$9"
    f_names, f_factor, f_days, f_months = ("Lists!$E$6:$E$11", "Lists!$F$6:$F$11",
                                           "Lists!$G$6:$G$11", "Lists!$H$6:$H$11")

    # ------------------------------------------------------------ Subscriptions
    cols = [  # letter, header, width, kind
        ("A", "Subscription or free trial", 28, "in"),
        ("B", "Category", 20, "in"),
        ("C", "Status", 12, "in"),
        ("D", "Cost per charge", 12, "in"),
        ("E", "How often", 15, "in"),
        ("F", "Next charge date", 15, "in"),
        ("G", "Cancel by (trials)", 15, "in"),
        ("H", "Paid with (nickname)", 24, "in"),
        ("I", "Notes", 34, "in"),
        ("J", "Monthly cost", 12, "calc"),
        ("K", "Yearly cost", 12, "calc"),
        ("L", "Next charge (auto)", 15, "calc"),
        ("M", "Days left", 9, "calc"),
        ("N", "Heads-up", 30, "calc"),
    ]
    paint(subs, f"A1:O{LAST + 2}", PAPER)
    brand_header(subs, 14, "OAK & OUTLAY  ·  SUBSCRIPTION & FREE-TRIAL TRACKER", "Subscriptions & free trials",
                 "Type in the white cells. The shaded cells fill in on their own.")
    # brand header in column B -> move to A on this sheet
    for r in (2, 3, 4):
        src = subs.cell(row=r, column=2)
        dst = subs.cell(row=r, column=1, value=src.value)
        dst.font = copy(src.font)
        dst.alignment = copy(src.alignment)
        src.value = None
    legend = subs.cell(row=5, column=1,
                       value="Color key:  white = type here  ·  shaded = fills in on its own  ·  gold = within 14 days  ·  red = within 7 days, or needs your attention")
    legend.font = font(9, MUTED)
    subs.row_dimensions[5].height = 18

    for letter, header, width, kind in cols:
        subs.column_dimensions[letter].width = width
        c = subs[f"{letter}{HDR}"]
        c.value = header
        c.font = font(9, WHITE, bold=True)
        c.fill = fill(OAK if kind == "in" else EVERGREEN)
        c.alignment = CENTER if letter != "A" else MID_WRAP
        c.border = BOX
    subs.row_dimensions[HDR].height = 32
    subs["F6"].comment = Comment("For a free trial, enter the date it turns into a paid charge. "
                                 "For a subscription, any past or upcoming charge date works: "
                                 "the 'Next charge (auto)' column rolls it forward for you.", "Oak & Outlay")
    subs["G6"].comment = Comment("Optional. If a company asks you to cancel before the trial ends "
                                 "(for example, 24 hours early), enter that date here.", "Oak & Outlay")
    subs["H6"].comment = Comment("Use a nickname such as 'Visa ending 1234'. Never enter full card "
                                 "numbers, passwords or security codes.", "Oak & Outlay")
    subs["D6"].comment = Comment("The amount of one charge. For a free trial, enter what it will cost "
                                 "once the trial ends.", "Oak & Outlay")

    # helper columns (hidden): P days apart, Q months apart, R key date, S sort key
    for letter, header in (("P", "days"), ("Q", "months"), ("R", "key date"), ("S", "sort key")):
        subs[f"{letter}{HDR}"] = header
        subs.column_dimensions[letter].hidden = True

    for r in range(FIRST, LAST + 1):
        subs.row_dimensions[r].height = 20
        for letter, _, _, kind in cols:
            c = subs[f"{letter}{r}"]
            c.fill = fill(WHITE if kind == "in" else LINEN)
            c.border = BOX
            c.font = font(10)
            c.alignment = MID
        subs[f"D{r}"].number_format = MONEY
        subs[f"F{r}"].number_format = DATE
        subs[f"G{r}"].number_format = DATE
        subs[f"J{r}"].number_format = MONEY
        subs[f"K{r}"].number_format = MONEY
        subs[f"L{r}"].number_format = DATE
        subs[f"M{r}"].number_format = "0"
        subs[f"M{r}"].alignment = Alignment(horizontal="center", vertical="center")

        subs[f"P{r}"] = f'=IFERROR(INDEX({f_days},MATCH($E{r},{f_names},0)),0)'
        subs[f"Q{r}"] = f'=IFERROR(INDEX({f_months},MATCH($E{r},{f_names},0)),0)'
        subs[f"J{r}"] = (f'=IF(OR($A{r}="",$D{r}="",$E{r}=""),"",'
                         f'$D{r}*IFERROR(INDEX({f_factor},MATCH($E{r},{f_names},0)),0))')
        subs[f"K{r}"] = f'=IF($J{r}="","",$J{r}*12)'
        mm = f'$Q{r}*CEILING(DATEDIF($F{r},TODAY(),"m")/$Q{r},1)'
        subs[f"L{r}"] = (
            f'=IF(OR($A{r}="",$F{r}="",$E{r}="",$C{r}="Cancelled",$C{r}="Paused"),"",'
            f'IF(AND($P{r}=0,$Q{r}=0),"",'
            f'IF($F{r}>=TODAY(),$F{r},'
            f'IF($P{r}>0,$F{r}+$P{r}*CEILING((TODAY()-$F{r})/$P{r},1),'
            f'IF(EDATE($F{r},{mm})>=TODAY(),EDATE($F{r},{mm}),'
            f'EDATE($F{r},{mm}+$Q{r}))))))'
        )
        subs[f"R{r}"] = (f'=IF(OR($A{r}="",$F{r}="",$C{r}="Cancelled",$C{r}="Paused"),"",'
                         f'IF($C{r}="Free trial",IF($G{r}<>"",$G{r},$F{r}),$L{r}))')
        subs[f"M{r}"] = f'=IF($R{r}="","",$R{r}-TODAY())'
        when = f'IF($M{r}=0,"today",IF($M{r}=1,"tomorrow","in "&$M{r}&" days"))'
        subs[f"N{r}"] = (
            f'=IF($A{r}="","",IF($C{r}="","Pick a status",'
            f'IF($C{r}="Cancelled","Cancelled",IF($C{r}="Paused","Paused",'
            f'IF(OR($D{r}="",$E{r}="",$F{r}=""),"Add cost, how often and date",'
            f'IF($C{r}="Free trial",IF($M{r}<0,"Trial date passed. Update status",'
            f'IF($G{r}<>"","Cancel-by date "&IF($M{r}=0,"is today",IF($M{r}=1,"is tomorrow","in "&$M{r}&" days")),"Trial ends "&{when})),'
            f'IF($M{r}<=14,"Charges "&{when},"On track")))))))'
        )
        subs[f"S{r}"] = f'=IF($R{r}="","",IF($R{r}<TODAY(),"",$R{r}+ROW()/100000))'

    if sample:
        for i, row in enumerate(SAMPLE_ROWS):
            r = FIRST + i
            name, cat, status, cost, freq, nxt, cancel_by, paid, notes = row
            subs[f"A{r}"] = name
            subs[f"B{r}"] = cat
            subs[f"C{r}"] = status
            subs[f"D{r}"] = cost
            subs[f"E{r}"] = freq
            if nxt.startswith("="):
                subs[f"F{r}"] = nxt
            else:
                from datetime import date
                y, m, d = map(int, nxt.split("-"))
                subs[f"F{r}"] = date(y, m, d)
            if cancel_by:
                subs[f"G{r}"] = cancel_by
            subs[f"H{r}"] = paid
            if notes:
                subs[f"I{r}"] = notes

    # validations
    dv_cat = DataValidation(type="list", formula1=f"={cat_rng}", allow_blank=True,
                            errorTitle="Pick a category", error="Choose a category from the list. You can rename categories on the Lists tab.")
    dv_status = DataValidation(type="list", formula1=f"={status_rng}", allow_blank=True,
                               errorTitle="Pick a status", error="Choose Active, Free trial, Paused or Cancelled.")
    dv_freq = DataValidation(type="list", formula1=f"={f_names}", allow_blank=True,
                             errorTitle="Pick how often", error="Choose how often this charges from the list.")
    dv_cost = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True,
                             errorTitle="Cost", error="Enter the amount of one charge, like 12.99.")
    dv_date = DataValidation(type="date", operator="greaterThan", formula1="36526", allow_blank=True,
                             errorTitle="Date", error="Enter a date, like 3/14/2027.")
    for dv, rng in ((dv_cat, "B"), (dv_status, "C"), (dv_freq, "E"), (dv_cost, "D")):
        dv.add(f"{rng}{FIRST}:{rng}{LAST}")
        subs.add_data_validation(dv)
    dv_date.add(f"F{FIRST}:G{LAST}")
    subs.add_data_validation(dv_date)

    # conditional formatting
    live = f'OR($C{FIRST}="Active",$C{FIRST}="Free trial")'
    subs.conditional_formatting.add(
        f"A{FIRST}:I{LAST}",
        FormulaRule(formula=[f'$C{FIRST}="Cancelled"'], font=Font(color=SOFT, strike=True)))
    subs.conditional_formatting.add(
        f"M{FIRST}:N{LAST}",
        FormulaRule(formula=[f'OR(LEFT($N{FIRST},16)="Trial date passe",AND(ISNUMBER($M{FIRST}),$M{FIRST}<=7,{live}))'],
                    fill=fill(RED_BG), font=Font(color=RED_TX, bold=True), stopIfTrue=True))
    subs.conditional_formatting.add(
        f"M{FIRST}:N{LAST}",
        FormulaRule(formula=[f'OR(AND(ISNUMBER($M{FIRST}),$M{FIRST}<=14,{live}),$N{FIRST}="Pick a status",LEFT($N{FIRST},8)="Add cost")'],
                    fill=fill(GOLD_BG), font=Font(color=GOLD_TX, bold=True), stopIfTrue=True))
    subs.conditional_formatting.add(
        f"N{FIRST}:N{LAST}",
        FormulaRule(formula=[f'$N{FIRST}="On track"'], font=Font(color=EVERGREEN)))

    subs.freeze_panes = f"B{FIRST}"
    subs.auto_filter.ref = f"A{HDR}:N{LAST}"
    subs.print_title_rows = f"{HDR}:{HDR}"
    subs.page_setup.orientation = "landscape"
    subs.page_setup.fitToWidth = 1
    subs.page_setup.fitToHeight = 0
    subs.sheet_properties.pageSetUpPr.fitToPage = True

    # ------------------------------------------------------------ Dashboard
    S = "Subscriptions!"
    rngA, rngB, rngC = f"{S}$A${FIRST}:$A${LAST}", f"{S}$B${FIRST}:$B${LAST}", f"{S}$C${FIRST}:$C${LAST}"
    rngD, rngJ, rngK = f"{S}$D${FIRST}:$D${LAST}", f"{S}$J${FIRST}:$J${LAST}", f"{S}$K${FIRST}:$K${LAST}"
    rngM, rngN = f"{S}$M${FIRST}:$M${LAST}", f"{S}$N${FIRST}:$N${LAST}"
    rngR, rngS = f"{S}$R${FIRST}:$R${LAST}", f"{S}$S${FIRST}:$S${LAST}"

    paint(dash, "A1:I75", PAPER)
    brand_header(dash, 9, "OAK & OUTLAY  ·  SUBSCRIPTION & FREE-TRIAL TRACKER", "Your subscriptions at a glance", None)
    dash["B4"] = '="Updates on its own from the Subscriptions tab. Today is "&TEXT(TODAY(),"mmmm d, yyyy")&"."'
    dash["B4"].font = font(10, MUTED)
    for letter, width in (("A", 3), ("B", 26), ("C", 2), ("D", 26), ("E", 2), ("F", 26), ("G", 2), ("H", 34), ("I", 3)):
        dash.column_dimensions[letter].width = width
    for letter in ("J", "K", "L"):
        dash.column_dimensions[letter].hidden = True

    cards = [
        # row, col, label, formula, number format, note formula/text, red-if-positive
        (6, "B", "Monthly cost", f'=SUMIFS({rngJ},{rngC},"Active")', MONEY, "What you pay each month for active subscriptions", False),
        (6, "D", "Yearly cost", f'=SUMIFS({rngK},{rngC},"Active")', MONEY, "The same subscriptions over a full year", False),
        (6, "F", "Active subscriptions", f'=COUNTIFS({rngC},"Active")', "0", "Things you're paying for right now", False),
        (6, "H", "Charges in the next 7 days", f'=SUMIFS({rngD},{rngC},"Active",{rngM},">=0",{rngM},"<=7")', MONEY,
         f'=COUNTIFS({rngC},"Active",{rngM},">=0",{rngM},"<=7")&IF(COUNTIFS({rngC},"Active",{rngM},">=0",{rngM},"<=7")=1," charge"," charges")&" coming up this week"', False),
        (11, "B", "Free trials running", f'=COUNTIFS({rngC},"Free trial")', "0", "Trials that haven't charged you yet", False),
        (11, "D", "Trials ending within 7 days", f'=COUNTIFS({rngC},"Free trial",{rngM},">=0",{rngM},"<=7")', "0", "Decide now: keep it or cancel it", True),
        (11, "F", "If you keep every trial", f'=SUMIFS({rngJ},{rngC},"Free trial")', '+$#,##0.00;-$#,##0.00;$0.00', "Added to your monthly cost", False),
        (11, "H", "Cancelled and no longer paying", f'=SUMIFS({rngK},{rngC},"Cancelled")', MONEY, "Per year, from the subscriptions you've cancelled", False),
    ]
    for row, col, label, formula, fmt, note, red in cards:
        dash.row_dimensions[row].height = 22
        dash.row_dimensions[row + 1].height = 36
        dash.row_dimensions[row + 2].height = 30
        lab = dash[f"{col}{row}"]
        lab.value = label.upper()
        lab.font = font(8, OAK, bold=True)
        lab.alignment = Alignment(vertical="bottom", indent=1)
        val = dash[f"{col}{row + 1}"]
        val.value = formula
        val.number_format = fmt
        val.font = font(20, INK, head=True)
        val.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        nt = dash[f"{col}{row + 2}"]
        nt.value = note
        nt.font = font(9, MUTED)
        nt.alignment = Alignment(vertical="top", wrap_text=True, indent=1)
        for rr in range(row, row + 3):
            cell = dash[f"{col}{rr}"]
            cell.fill = fill(CARD)
            cell.border = Border(left=thin, right=thin,
                                 top=thin if rr == row else None,
                                 bottom=thin if rr == row + 2 else None)
        if red:
            dash.conditional_formatting.add(
                f"{col}{row + 1}",
                FormulaRule(formula=[f"{col}{row + 1}>0"], font=Font(color=RED_TX, bold=True)))
    for spacer in (5, 9, 10, 14):
        dash.row_dimensions[spacer].height = 12

    # Coming up next
    def section(row, title, sub):
        c = dash[f"B{row}"]
        c.value = title
        c.font = font(15, INK, head=True)
        dash.row_dimensions[row].height = 28
        if sub:
            s = dash[f"B{row + 1}"]
            s.value = sub
            s.font = font(9, MUTED)

    section(15, "Coming up next", "Your next 8 charges and trial deadlines, soonest first.")
    th = 17
    for col, text in (("B", "Date"), ("D", "Subscription or trial"), ("F", "Amount"), ("H", "Heads-up")):
        c = dash[f"{col}{th}"]
        c.value = text
        c.font = font(9, WHITE, bold=True)
    for col in "BCDEFGH":
        dash[f"{col}{th}"].fill = fill(OAK)
    dash.row_dimensions[th].height = 22
    for k in range(1, 9):
        r = th + k
        dash.row_dimensions[r].height = 22
        dash[f"J{r}"] = f'=IFERROR(SMALL({rngS},{k}),"")'
        dash[f"K{r}"] = f'=IF(J{r}="","",MATCH(J{r},{rngS},0))'
        dash[f"L{r}"] = f'=IF(K{r}="","",INDEX({rngM},K{r}))'
        dash[f"B{r}"] = f'=IF(K{r}="","",INDEX({rngR},K{r}))'
        dash[f"D{r}"] = f'=IF(K{r}="","",INDEX({rngA},K{r}))'
        dash[f"F{r}"] = f'=IF(K{r}="","",INDEX({rngD},K{r}))'
        dash[f"H{r}"] = f'=IF(K{r}="","",INDEX({rngN},K{r}))'
        dash[f"B{r}"].number_format = DATE
        dash[f"F{r}"].number_format = MONEY
        for col in "BCDEFGH":
            cell = dash[f"{col}{r}"]
            cell.fill = fill(CARD)
            cell.border = BOTTOM
            cell.font = font(10)
            cell.alignment = MID
    dash.conditional_formatting.add(
        f"H{th + 1}:H{th + 8}",
        FormulaRule(formula=[f'AND(ISNUMBER($L{th + 1}),$L{th + 1}<=7)'], fill=fill(RED_BG), font=Font(color=RED_TX, bold=True), stopIfTrue=True))
    dash.conditional_formatting.add(
        f"H{th + 1}:H{th + 8}",
        FormulaRule(formula=[f'AND(ISNUMBER($L{th + 1}),$L{th + 1}<=14)'], fill=fill(GOLD_BG), font=Font(color=GOLD_TX, bold=True), stopIfTrue=True))
    attn = th + 9
    need = f'(COUNTIF({rngN},"Trial date passed*")+COUNTIF({rngN},"Add cost*")+COUNTIF({rngN},"Pick a status"))'
    dash[f"B{attn}"] = (f'=IF({need}>0,"Needs your attention: "&{need}&IF({need}=1," row"," rows")'
                        f'&" on the Subscriptions tab: missing details, or a trial date that has passed.",'
                        f'IF(J{th + 1}="","Nothing coming up yet. Add your subscriptions on the Subscriptions tab.",""))')
    dash[f"B{attn}"].font = font(9, MUTED, italic=True)
    dash.row_dimensions[attn].height = 20
    dash.conditional_formatting.add(
        f"B{attn}", FormulaRule(formula=[f'LEFT($B${attn},5)="Needs"'], font=Font(color=RED_TX, bold=True, italic=False)))

    # Category breakdown
    sec = attn + 2
    section(sec, "Monthly cost by category", "Active subscriptions only. Rename categories on the Lists tab.")
    ch = sec + 2
    for col, text in (("B", "Category"), ("D", "Monthly"), ("F", "Yearly"), ("H", "Share of monthly cost")):
        c = dash[f"{col}{ch}"]
        c.value = text
        c.font = font(9, WHITE, bold=True)
    for col in "BCDEFGH":
        dash[f"{col}{ch}"].fill = fill(OAK)
    dash.row_dimensions[ch].height = 22
    first_cat = ch + 1
    for i in range(len(CATEGORIES)):
        r = first_cat + i
        dash.row_dimensions[r].height = 20
        dash[f"B{r}"] = f'=IF(Lists!$A${6 + i}="","",Lists!$A${6 + i})'
        dash[f"D{r}"] = f'=IF(B{r}="","",SUMIFS({rngJ},{rngB},B{r},{rngC},"Active"))'
        dash[f"F{r}"] = f'=IF(D{r}="","",D{r}*12)'
        dash[f"H{r}"] = f'=IF(OR(D{r}="",$D${first_cat + len(CATEGORIES)}=0),"",D{r}/$D${first_cat + len(CATEGORIES)})'
        dash[f"D{r}"].number_format = MONEY
        dash[f"F{r}"].number_format = MONEY
        dash[f"H{r}"].number_format = "0%"
        for col in "BCDEFGH":
            cell = dash[f"{col}{r}"]
            cell.fill = fill(CARD)
            cell.border = BOTTOM
            cell.font = font(10)
            cell.alignment = MID
    tot = first_cat + len(CATEGORIES)
    dash[f"B{tot}"] = "Total"
    dash[f"D{tot}"] = f"=SUM(D{first_cat}:D{tot - 1})"
    dash[f"F{tot}"] = f"=SUM(F{first_cat}:F{tot - 1})"
    dash[f"D{tot}"].number_format = MONEY
    dash[f"F{tot}"].number_format = MONEY
    for col in "BCDEFGH":
        cell = dash[f"{col}{tot}"]
        cell.fill = fill(LINEN)
        cell.font = font(10, bold=True)
        cell.border = Border(top=Side(style="medium", color=OAK))
    dash.row_dimensions[tot].height = 22

    chart = BarChart()
    chart.type = "bar"
    chart.style = 2
    chart.roundedCorners = False
    chart.legend = None
    chart.title = None
    data = Reference(dash, min_col=4, min_row=ch, max_row=tot - 1)
    cats = Reference(dash, min_col=2, min_row=first_cat, max_row=tot - 1)
    chart.add_data(data, titles_from_data=True)
    chart.set_categories(cats)
    ser = chart.series[0]
    ser.graphicalProperties = GraphicalProperties(solidFill=OAK)
    ser.graphicalProperties.line = LineProperties(solidFill=OAK)
    chart.gapWidth = 60
    chart.x_axis.delete = False
    chart.y_axis.delete = False
    chart.x_axis.scaling.orientation = "maxMin"  # first category at the top
    chart.y_axis.majorGridlines = None
    chart.y_axis.numFmt = '$#,##0'
    chart.y_axis.number_format = '$#,##0'
    chart.height = 9
    chart.width = 22
    dash.add_chart(chart, f"B{tot + 2}")

    up = tot + 22
    dash[f"B{up}"] = "Want the whole picture?"
    dash[f"B{up}"].font = font(13, INK, head=True)
    dash[f"B{up + 1}"] = ("The Oak & Outlay Household Dashboard adds every bill, a Bill Calendar, Payment and Savings Logs "
                          "and Home Maintenance, all in one calm spreadsheet.")
    dash[f"B{up + 1}"].font = font(10, MUTED)
    dash[f"B{up + 1}"].alignment = WRAP
    dash.merge_cells(f"B{up + 1}:H{up + 1}")
    dash.row_dimensions[up + 1].height = 30
    link = dash[f"B{up + 2}"]
    link.value = "See the Household Dashboard at oakandoutlay.com"
    link.hyperlink = PRODUCT_URL
    link.font = font(10, OAK, bold=True, underline="single")
    paint(dash, f"A{up + 3}:I{up + 4}", PAPER)
    dash.print_area = f"A1:I{up + 2}"
    dash.page_setup.orientation = "portrait"
    dash.page_setup.fitToWidth = 1
    dash.page_setup.fitToHeight = 0
    dash.sheet_properties.pageSetUpPr.fitToPage = True

    # ------------------------------------------------------------ Start Here
    paint(start, "A1:D60", PAPER)
    brand_header(start, 4, "OAK & OUTLAY  ·  A FREE GIFT", "Subscription & Free-Trial Tracker",
                 "Every subscription and free trial in one calm place, so nothing renews by surprise.")
    start.column_dimensions["A"].width = 3
    start.column_dimensions["B"].width = 5
    start.column_dimensions["C"].width = 96
    start.column_dimensions["D"].width = 3
    r = 6
    which = (("This is the SAMPLE file, filled in with made-up examples so you can see how everything works. "
              "When you're ready, open your blank copy and add your own.")
             if sample else
             ("This is your BLANK copy, ready for your own subscriptions. "
              "Want to see a finished example first? Open the sample file."))
    c = start.cell(row=r, column=2, value=which)
    c.font = font(10, EVERGREEN, bold=True)
    c.alignment = WRAP
    start.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
    start.row_dimensions[r].height = 30
    for col in (2, 3):
        start.cell(row=r, column=col).fill = fill(LINEN)

    def h(row, text):
        cc = start.cell(row=row, column=2, value=text)
        cc.font = font(14, INK, head=True)
        start.row_dimensions[row].height = 26

    def p(row, num, text, height=30):
        if num:
            n = start.cell(row=row, column=2, value=num)
            n.font = font(14, OAK, head=True)
            n.alignment = Alignment(vertical="top")
        t = start.cell(row=row, column=3, value=text)
        t.font = font(10)
        t.alignment = WRAP
        start.row_dimensions[row].height = height

    h(8, "Set up in three steps")
    p(9, "1", "Open the Subscriptions tab. On each row, type a subscription or free trial in the white cells: "
              "its name, category, status, cost and how often it charges.")
    p(10, "2", "Add the next charge date. For a free trial, enter the date it turns into a paid charge. "
               "If the company asks you to cancel earlier, add that date under \"Cancel by\".")
    p(11, "3", "Check the Dashboard. Your totals, the next 8 charges and any trials that need a decision "
               "fill in on their own.")

    h(13, "Color key")
    keys = [(WHITE, "White cells: type here."),
            (LINEN, "Shaded cells: these fill in on their own. No need to touch them."),
            (GOLD_BG, "Gold: a charge or trial deadline is within 14 days, or a row is missing details."),
            (RED_BG, "Red: a charge or trial deadline is within 7 days, or a trial date has passed.")]
    for i, (color, text) in enumerate(keys):
        row = 14 + i
        sw = start.cell(row=row, column=2)
        sw.fill = fill(color)
        sw.border = BOX
        t = start.cell(row=row, column=3, value=text)
        t.font = font(10)
        t.alignment = MID
        start.row_dimensions[row].height = 20

    h(19, "Good to know")
    p(20, "•", "Works in Google Sheets (with a free Google account) and in Microsoft Excel 2019 or newer, including "
               "Microsoft 365. Apple Numbers can open it, but some features, like drop-down menus, won't work there.")
    p(21, "•", "Next charge dates roll forward on their own. Enter any past or upcoming charge date and the "
               "tracker works out the next one.")
    p(22, "•", "The flags are color warnings inside this spreadsheet. They are not email or phone reminders, "
               "so open your tracker regularly and decide on each trial in time.")
    p(23, "•", "Your privacy: this file never connects to your bank. Use nicknames such as \"Visa ending 1234\". "
               "Never enter full card numbers, passwords or security codes.")
    p(24, "•", "Rename categories on the Lists tab, and every drop-down updates.")
    p(25, "•", "This is an organizing tool, not financial, tax or legal advice. It does not cancel subscriptions "
               "or make payments for you.")

    h(27, "Want the whole picture?")
    p(28, None, "The Oak & Outlay Household Dashboard keeps every bill, subscription, free trial and home upkeep "
                "task in one calm spreadsheet, with a Bill Calendar, Payment and Savings Logs and Home Maintenance.", 32)
    lk = start.cell(row=29, column=3, value="See the Household Dashboard at oakandoutlay.com")
    lk.hyperlink = PRODUCT_URL
    lk.font = font(10, OAK, bold=True, underline="single")

    ft = start.cell(row=31, column=2,
                    value="© 2026 Oak & Outlay. Free for personal use. Please don't resell this file. "
                          "Want to share it? Send friends to oakandoutlay.com. Questions: hello@oakandoutlay.com")
    ft.font = font(9, MUTED)
    ft.alignment = WRAP
    start.merge_cells("B31:C31")
    start.row_dimensions[31].height = 28
    start.page_setup.orientation = "portrait"
    start.page_setup.fitToWidth = 1
    start.page_setup.fitToHeight = 0
    start.sheet_properties.pageSetUpPr.fitToPage = True

    # ------------------------------------------------------------ alignment polish
    for r in range(FIRST, LAST + 1):
        for col in "ABCEHIN":
            subs[f"{col}{r}"].alignment = Alignment(vertical="center", indent=1)
        for col in "DJK":
            subs[f"{col}{r}"].alignment = Alignment(horizontal="right", vertical="center", indent=1)
        for col in "FGL":
            subs[f"{col}{r}"].alignment = Alignment(horizontal="center", vertical="center")
    right = Alignment(horizontal="right", vertical="center", indent=1)
    left = Alignment(horizontal="left", vertical="center", indent=1)
    for r in range(th, th + 9):
        for col in "BDH":
            dash[f"{col}{r}"].alignment = left
        dash[f"F{r}"].alignment = right
    for r in range(ch, tot + 1):
        dash[f"B{r}"].alignment = left
        for col in "DFH":
            dash[f"{col}{r}"].alignment = right

    wb.active = 0
    wb.properties.title = "Oak & Outlay Subscription & Free-Trial Tracker"
    wb.properties.creator = "Oak & Outlay"
    wb.properties.subject = "Free subscription and free-trial tracker"
    name = "Oak-and-Outlay_Subscription-Tracker_{}.xlsx".format("Sample" if sample else "Blank")
    path = OUT / name
    wb.save(path)
    return path


if __name__ == "__main__":
    for s in (True, False):
        print(build(s))
