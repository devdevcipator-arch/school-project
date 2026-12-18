import { describe, expect, it } from "vitest";
import { formatSize, plainText, readUnit, safeHtml } from "@/lib/announcements";
import { textToHtml } from "@/lib/brevo";
import { onTimeStreak } from "@/lib/myAttendance";
import { initialsOf } from "@/lib/principalAccount";
import type { DayRecord } from "@/lib/teacherAttendance";

describe("safeHtml (notice bodies rendered to every reader)", () => {
  it("keeps the composer's formatting tags without attributes", () => {
    expect(safeHtml('<p class="x"><strong style="color:red">Hi</strong><br/></p>')).toBe("<p><strong>Hi</strong><br></p>");
  });

  it("drops script, img, iframe, svg and links", () => {
    const out = safeHtml('<script>alert(1)</script><img src=x onerror=alert(1)><iframe src="//evil"></iframe><svg onload=alert(1)></svg><a href="javascript:alert(1)">x</a>');
    expect(out).not.toMatch(/<(script|img|iframe|svg|a)\b/i);
    expect(out).not.toMatch(/on\w+=/i);
  });

  it("strips event handlers from allowed tags", () => {
    expect(safeHtml('<p onclick="alert(1)">x</p>')).toBe("<p>x</p>");
    expect(safeHtml('<B ONMOUSEOVER="alert(1)">x</B>')).toBe("<b>x</b>");
  });
});

describe("plainText", () => {
  it("turns blocks into spaces and keeps inline punctuation tight", () => {
    expect(plainText("<p>Meeting at <b>3 PM</b>.</p><p>Bring&nbsp;books</p>")).toBe("Meeting at 3 PM. Bring books");
  });
});

describe("small formatters", () => {
  it("formats file sizes", () => {
    expect(formatSize(10)).toBe("1 KB");
    expect(formatSize(250_000)).toBe("250 KB");
    expect(formatSize(2_500_000)).toBe("2.5 MB");
  });

  it("counts read receipts in the right unit", () => {
    expect(readUnit("staff" as never)).toBe("Teachers");
    expect(readUnit("school" as never)).toBe("Recipients");
    expect(readUnit("class" as never)).toBe("Students");
  });

  it("builds initials, ignoring titles", () => {
    expect(initialsOf("Dr. Sara Ahmed Khan")).toBe("SK");
    expect(initialsOf("mr ali")).toBe("A");
    expect(initialsOf("  ")).toBe("?");
  });

  it("counts the on-time streak from the latest record", () => {
    const r = (state: string) => ({ date: "2026-12-01", state }) as unknown as DayRecord;
    expect(onTimeStreak([r("present"), r("present"), r("late"), r("present")])).toBe(2);
    expect(onTimeStreak([])).toBe(0);
  });
});

describe("textToHtml (email bodies)", () => {
  it("escapes HTML and keeps line breaks", () => {
    const html = textToHtml('Dear <Ali> & "family",\r\nFees are due.');
    expect(html).toContain("Dear &lt;Ali&gt; &amp; &quot;family&quot;,<br>Fees are due.");
    expect(html).not.toContain("<Ali>");
  });
});
