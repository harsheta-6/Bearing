export const randomUUID = () => crypto.randomUUID();

export function shareSummary(html: string) {
  if (!confirm("Open the unencrypted summary for printing or saving as PDF?")) return;
  const viewer = window.open("", "_blank");
  if (!viewer) throw new Error("Allow pop-ups to print the summary.");
  viewer.opener = null;
  viewer.document.write(html);
  viewer.document.close();
  viewer.print();
}
