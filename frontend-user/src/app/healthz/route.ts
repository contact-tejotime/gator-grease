/** Health check for Coolify: this app answers. The API has its own check. */
export function GET() {
  return Response.json({ status: "ok" });
}
