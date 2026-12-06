// TODO(phase 3): serve this install's did:web document with its public
// signing keys. Until then the route exists only to prove server routes work.
export function loader() {
  return Response.json(
    { error: "This community does not publish a DID document yet." },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}
