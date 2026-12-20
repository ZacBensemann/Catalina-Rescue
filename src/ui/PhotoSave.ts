/** Capture the rendered WebGL buffer before yielding the frame to the browser.
 * Resolves when the download is requested. Only the browser knows if it was saved. */
export async function saveFlightPhoto(canvas:HTMLCanvasElement,model:string):Promise<void>{
  if(!canvas.width || !canvas.height)throw new Error('No flight frame is available. Try again.');
  const taken=new Date().toISOString().replace(/[:.]/g,'-');
  let png:Blob|null;
  try{
    // The Promise executor runs synchronously, even though encoding may finish later.
    png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
  }catch{
    throw new Error('This browser could not capture the flight frame.');
  }
  if(!png?.size || png.type!=='image/png')throw new Error('Could not create the PNG. Try again.');

  const aircraft=model.toLowerCase().slice(0,48).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'flight';
  const link=document.createElement('a');
  if(!('download' in link))throw new Error('This browser does not support photo downloads.');
  link.download=`mayday-pacific-${aircraft}-${taken}.png`;
  link.hidden=true;
  let url:string|undefined;
  try{
    url=URL.createObjectURL(png);
    link.href=url;
    document.body.append(link);
    link.click();
  }catch{
    if(url)URL.revokeObjectURL(url);
    throw new Error('Could not start the PNG download. Check your browser’s download settings.');
  }finally{
    link.remove();
  }
  // Keep the URL valid while the browser hands off the download.
  const pending=url;
  setTimeout(()=>URL.revokeObjectURL(pending),30_000);
}
