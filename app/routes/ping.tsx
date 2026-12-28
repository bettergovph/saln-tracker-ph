export function loader() {
  return new Response("pong", {
    headers: {
      "Content-Type": "text/plain",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "X-Archive-Revision": process.env.ARCHIVE_RELEASE_REVISION || 'local',
    },
  });
}
