export function Slop({ html }: { html: string }) {
  return (
    <div>
      <h1 className="bg-clip-text text-transparent">Hello</h1>
      <div className="rounded-2xl p-4">Card</div>
      <div className="shadow-xl">Lifted</div>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <div className="bg-gradient-to-r from-pink-500 via-purple-500 to-blue-500">CTA</div>
      <p className="text-ink">fine line</p>
    </div>
  );
}
