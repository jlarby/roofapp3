
import React, { useRef, useState, useEffect } from 'react';

function distance(a,b){ return Math.hypot(a.x-b.x, a.y-b.y); }
function centroid(points){ let x=0,y=0; for(const p of points){ x+=p.x; y+=p.y; } return {x:x/points.length, y:y/points.length}; }

export default function App(){
  const canvasRef = useRef();
  const imgRef = useRef();
  const [imageSrc, setImageSrc] = useState(null);
  const [cvReady, setCvReady] = useState(false);
  const [scalePts, setScalePts] = useState([]);
  const [realScale, setRealScale] = useState(1.0);
  const [pxPerMeter, setPxPerMeter] = useState(null);
  const [pitch, setPitch] = useState(20);
  const [sheetCover, setSheetCover] = useState(0.76);
  const [faces, setFaces] = useState([]);
  const [edges, setEdges] = useState([]);
  const [report, setReport] = useState(null);
  const [processing, setProcessing] = useState(false);

  useEffect(()=>{
    const id = setInterval(()=>{
      if(window.cv && window.cv.Mat){ setCvReady(true); clearInterval(id); }
    }, 200);
    return ()=> clearInterval(id);
  },[]);

  useEffect(()=>{ if(imageSrc){ const img = new Image(); img.onload = ()=>{ imgRef.current = img; const c = canvasRef.current; c.width = img.width; c.height = img.height; drawAll(); }; img.src = imageSrc; } }, [imageSourceToTrigger(imageSrc)]);

  useEffect(()=>{ drawAll(); }, [faces, edges, scalePts, pxPerMeter]);

  function imageSourceToTrigger(src){ return src; }

  function drawAll(){
    const c = canvasRef.current;
    if(!c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0,0,c.width,c.height);
    if(imageSrc && imgRef.current){ ctx.drawImage(imgRef.current,0,0,c.width,c.height); }
    // faces
    for(const f of faces){
      ctx.beginPath(); ctx.moveTo(f.points[0].x,f.points[0].y);
      for(let i=1;i<f.points.length;i++) ctx.lineTo(f.points[i].x,f.points[i].y);
      ctx.closePath();
      ctx.fillStyle='rgba(200,200,0,0.06)'; ctx.fill();
      ctx.strokeStyle='rgba(0,0,0,0.12)'; ctx.stroke();
      if(f.fall) drawArrow(ctx, f.centroid, {x:f.centroid.x+f.fall.x*30, y:f.centroid.y+f.fall.y*30});
    }
    // edges
    for(const e of edges){
      ctx.beginPath(); ctx.lineWidth = 4;
      ctx.strokeStyle = e.type==='ridge'?'red':e.type==='hip'?'orange':e.type==='valley'?'blue':e.type==='eave'?'green':'black';
      ctx.moveTo(e.a.x,e.a.y); ctx.lineTo(e.b.x,e.b.y); ctx.stroke();
      if(pxPerMeter){
        const lenM = (e.lengthPx / pxPerMeter).toFixed(2);
        const mid = {x:(e.a.x+e.b.x)/2, y:(e.a.y+e.b.y)/2};
        ctx.fillStyle='white'; ctx.fillRect(mid.x-30, mid.y-14, 60, 18);
        ctx.fillStyle='black'; ctx.fillText(lenM + ' m', mid.x-25, mid.y);
      }
    }
    // scale points
    for(const p of scalePts){ ctx.fillStyle='yellow'; ctx.beginPath(); ctx.arc(p.x,p.y,6,0,Math.PI*2); ctx.fill(); }
    if(scalePts.length===2){ ctx.beginPath(); ctx.strokeStyle='yellow'; ctx.moveTo(scalePts[0].x,scalePts[0].y); ctx.lineTo(scalePts[1].x,scalePts[1].y); ctx.stroke(); const mid={x:(scalePts[0].x+scalePts[1].x)/2, y:(scalePts[0].y+scalePts[1].y)/2}; ctx.fillStyle='yellow'; ctx.fillRect(mid.x-40, mid.y-14, 80, 18); ctx.fillStyle='black'; ctx.fillText((realScale.toFixed(2) + ' m'), mid.x-30, mid.y); }
  }

  function drawArrow(ctx, from, to){
    const headlen = 8;
    const dx = to.x - from.x, dy = to.y - from.y;
    const angle = Math.atan2(dy, dx);
    ctx.beginPath(); ctx.strokeStyle='black'; ctx.lineWidth=2; ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(to.x, to.y); ctx.lineTo(to.x - headlen*Math.cos(angle - Math.PI/6), to.y - headlen*Math.sin(angle - Math.PI/6)); ctx.lineTo(to.x - headlen*Math.cos(angle + Math.PI/6), to.y - headlen*Math.sin(angle + Math.PI/6)); ctx.closePath(); ctx.fillStyle='black'; ctx.fill();
  }

  function handleImage(e){
    const f = e.target.files[0]; if(!f) return; setImageSrc(URL.createObjectURL(f)); setFaces([]); setEdges([]); setReport(null); setScalePts([]); setPxPerMeter(null);
  }

  function canvasClick(evt){
    const rect = canvasRef.current.getBoundingClientRect();
    const p = {x: evt.clientX - rect.left, y: evt.clientY - rect.top};
    if(scalePts.length < 2){ setScalePts(prev => { const n = [...prev, p]; if(n.length===2 && realScale>0){ const d = distance(n[0], n[1]); setPxPerMeter(d / realScale); } return n; }); }
    else { setScalePts([p]); setPxPerMeter(null); }
  }

  async function autoDetect(){
    if(!window.cv){ alert('OpenCV.js not loaded'); return; }
    if(!imgRef.current){ alert('Upload image first'); return; }
    setProcessing(true);
    try{
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(imgRef.current,0,0,canvas.width,canvas.height);
      let src = cv.imread(canvas);
      let gray = new cv.Mat();
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0);
      let blur = new cv.Mat();
      cv.GaussianBlur(gray, blur, new cv.Size(5,5), 0);
      let edgesMat = new cv.Mat();
      cv.Canny(blur, edgesMat, 50, 150);
      // morphological closing/opening to remove noise and connect edges
      let kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5,5));
      cv.morphologyEx(edgesMat, edgesMat, cv.MORPH_CLOSE, kernel);
      cv.dilate(edgesMat, edgesMat, kernel);
      let contours = new cv.MatVector(), hierarchy = new cv.Mat();
      cv.findContours(edgesMat, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      const minArea = (canvas.width * canvas.height) * 0.0003;
      const detected = [];
      for(let i=0;i<contours.size();i++){
        const cnt = contours.get(i);
        const area = cv.contourArea(cnt, false);
        if(area < minArea){ cnt.delete(); continue; }
        const approx = new cv.Mat();
        cv.approxPolyDP(cnt, approx, 5, true);
        const pts = [];
        for(let r=0;r<approx.rows;r++){
          pts.push({x: approx.data32S[r*2], y: approx.data32S[r*2+1]});
        }
        detected.push({points: pts, area});
        approx.delete(); cnt.delete();
      }
      src.delete(); gray.delete(); blur.delete(); edgesMat.delete(); contours.delete(); hierarchy.delete();
      // build segments and classify
      function segsFromPoly(poly, fid){ const segs=[]; for(let i=0;i<poly.length;i++){ const a=poly[i], b=poly[(i+1)%poly.length]; segs.push({a,b,fid}); } return segs; }
      const fdata = detected.map((f,i)=> ({id:i, points: f.points, centroid: centroid(f.points)}));
      const allSegs = [];
      for(const f of fdata) allSegs.push(...segsFromPoly(f.points, f.id));
      const used = new Set();
      const edgeList = [];
      for(let i=0;i<allSegs.length;i++){
        if(used.has(i)) continue;
        const s1 = allSegs[i];
        let matched = false;
        for(let j=i+1;j<allSegs.length;j++){
          const s2 = allSegs[j];
          const tol = 8; // tolerance
          function near(p,q){ return Math.hypot(p.x-q.x,p.y-q.y) < tol; }
          if((near(s1.a, s2.a) && near(s1.b, s2.b)) || (near(s1.a, s2.b) && near(s1.b, s2.a))){
            edgeList.push({a: s1.a, b: s1.b, f1: s1.fid, f2: s2.fid, type: 'unknown', lengthPx: distance(s1.a, s1.b)});
            used.add(i); used.add(j); matched = true; break;
          }
        }
        if(!matched){
          edgeList.push({a: s1.a, b: s1.b, f1: s1.fid, f2: null, type: 'eave', lengthPx: distance(s1.a, s1.b)});
        }
      }
      // classify edges into ridge/valley/hip/eave using centroid relations and local brightness heuristic
      for(const e of edgeList){
        if(e.f2 === null){ e.type = 'eave'; continue; }
        const fA = fdata.find(x=>x.id===e.f1); const fB = fdata.find(x=>x.id===e.f2);
        const mid = {x:(e.a.x+e.b.x)/2, y:(e.a.y+e.b.y)/2};
        const vA = {x: fA.centroid.x - mid.x, y: fA.centroid.y - mid.y};
        const vB = {x: fB.centroid.x - mid.x, y: fB.centroid.y - mid.y};
        const dot = vA.x * vB.x + vA.y * vB.y;
        if(dot > 0){
          // same side: ridge or valley. Use average intensity to decide: sample small area around mid
          try{
            const sample = sampleIntensity(canvas, mid, 6);
            // brighter towards sky/top could indicate ridge (lighter), darker could be valley (shadow)
            e.type = (sample > 110) ? 'ridge' : 'valley';
          }catch(err){
            const avgY = (fA.centroid.y + fB.centroid.y)/2;
            e.type = (avgY < mid.y) ? 'ridge' : 'valley';
          }
        } else {
          e.type = 'hip';
        }
      }
      // compute face falls
      const faceObjs = fdata.map(f=> ({ id: f.id, points: f.points, centroid: f.centroid, fall: null }));
      for(const f of faceObjs){
        const incident = edgeList.filter(e=> e.f1 === f.id || e.f2 === f.id);
        const ridgeEdges = incident.filter(e=> e.type === 'ridge' || e.type === 'hip');
        const eaveEdges = incident.filter(e=> e.type === 'eave' || e.type === 'valley');
        if(ridgeEdges.length > 0 && eaveEdges.length > 0){
          const ridgeCent = centroid(ridgeEdges.flatMap(r=> [r.a, r.b]));
          const eaveCent = centroid(eaveEdges.flatMap(r=> [r.a, r.b]));
          const vec = {x: eaveCent.x - ridgeCent.x, y: eaveCent.y - ridgeCent.y};
          const mag = Math.hypot(vec.x, vec.y) || 1;
          f.fall = {x: vec.x/mag, y: vec.y/mag};
        } else if(eaveEdges.length > 0){
          const eaveCent = centroid(eaveEdges.flatMap(r=> [r.a, r.b]));
          const vec = {x: eaveCent.x - f.centroid.x, y: eaveCent.y - f.centroid.y};
          const mag = Math.hypot(vec.x, vec.y) || 1;
          f.fall = {x: vec.x/mag, y: vec.y/mag};
        } else {
          f.fall = {x:0, y:1};
        }
      }
      const normFaces = faceObjs.map(f=> ({ id: f.id, points: f.points, centroid: f.centroid, fall: f.fall }));
      const normEdges = edgeList.map((e, idx)=> ({ id: idx, a: e.a, b: e.b, f1: e.f1, f2: e.f2, type: e.type, lengthPx: e.lengthPx }));
      setFaces(normFaces); setEdges(normEdges); computeReport(normEdges, normFaces);
    }catch(err){
      console.error('Detection error', err);
      alert('Detection error: ' + err.message);
    }finally{
      setProcessing(false);
    }
  } // end autoDetect

  function sampleIntensity(canvas, pt, radius){
    const ctx = canvas.getContext('2d');
    const x = Math.max(0, Math.min(canvas.width-1, Math.round(pt.x)));
    const y = Math.max(0, Math.min(canvas.height-1, Math.round(pt.y)));
    const r = Math.max(1, Math.round(radius));
    const img = ctx.getImageData(Math.max(0,x-r), Math.max(0,y-r), Math.min(r*2+1, canvas.width-x+r), Math.min(r*2+1, canvas.height-y+r));
    let sum=0, cnt=0;
    for(let i=0;i<img.data.length;i+=4){
      const v = (img.data[i]+img.data[i+1]+img.data[i+2])/3;
      sum += v; cnt++;
    }
    return (cnt>0) ? (sum/cnt) : 128;
  }

  function computeReport(edgesList, facesList){
    if(!pxPerMeter){ alert('Set scale first'); return; }
    const totals = { eave:0, valley:0, hip:0, ridge:0 };
    for(const e of edgesList){
      const m = e.lengthPx / pxPerMeter;
      if(e.type==='eave') totals.eave += m;
      if(e.type==='valley') totals.valley += m;
      if(e.type==='hip') totals.hip += m;
      if(e.type==='ridge') totals.ridge += m;
    }
    const facesPlan = facesList.map(f=>{
      const incident = edgesList.filter(e=> e.f1===f.id || e.f2===f.id);
      const eaves = incident.filter(e=> e.type==='eave' || e.type==='valley');
      let avgDepthPx = 0;
      if(eaves.length>0){
        let sum=0;
        for(const ev of eaves){ const mid = {x:(ev.a.x+ev.b.x)/2, y:(ev.a.y+ev.b.y)/2}; sum += distance(f.centroid, mid); }
        avgDepthPx = sum / eaves.length;
      } else {
        avgDepthPx = 100;
      }
      const avgDepthM_plan = avgDepthPx / pxPerMeter;
      const pitchRad = (pitch * Math.PI)/180.0;
      const slopeFactor = 1/Math.cos(pitchRad);
      const depthSurface = avgDepthM_plan * slopeFactor;
      const perimPx = perimeter(f.points);
      const approxWidthM = (perimPx / 4) / pxPerMeter;
      const sheetsAcross = Math.ceil( approxWidthM / sheetCover );
      const sheetLengthRequired = depthSurface;
      const orientation = (f.fall && f.fall.x >= 0) ? 'LTR' : 'RTL';
      return { faceId: f.id, avgDepthPlanM: avgDepthM_plan, depthSurfaceM: depthSurface, approxWidthM, sheetsAcross, sheetLengthRequired, orientation };
    });
    const offcuts = [];
    for(const fp of facesPlan){
      const fullWidth = fp.sheetsAcross * sheetCover;
      const wasteWidth = fullWidth - fp.approxWidthM;
      if(wasteWidth > 0.001){
        offcuts.push({ faceId: fp.faceId, width: wasteWidth, length: fp.sheetLengthRequired, orientation: fp.orientation });
      }
    }
    const reusePairs = [];
    const used = new Set();
    for(let i=0;i<offcuts.length;i++){
      if(used.has(i)) continue;
      for(let j=i+1;j<offcuts.length;j++){
        if(used.has(j)) continue;
        const a = offcuts[i], b = offcuts[j];
        if(a.orientation === b.orientation && Math.abs(a.width - b.width)/Math.max(a.width,b.width) < 0.15 && Math.abs(a.length - b.length)/Math.max(a.length,b.length) < 0.25){
          reusePairs.push({ a: a.faceId, b: b.faceId, width: (a.width + b.width)/2, length: Math.min(a.length, b.length) });
          used.add(i); used.add(j); break;
        }
      }
    }
    const totalSheets = facesPlan.reduce((s,fp)=> s + fp.sheetsAcross, 0);
    const out = { totals, facesPlan, offcuts, reusePairs, totalSheets };
    setReport(out);
    return out;
  }

  function perimeter(pts){ let s=0; for(let i=0;i<pts.length;i++){ s += distance(pts[i], pts[(i+1)%pts.length]); } return s; }

  function exportResults(){
    const canvas = canvasRef.current;
    canvas.toBlob(blob=>{ const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href=url; a.download='annotated_roof.png'; a.click(); });
    if(report){
      let csv = 'type,total_meters\n';
      csv += `eave,${report.totals.eave.toFixed(2)}\n`;
      csv += `valley,${report.totals.valley.toFixed(2)}\n`;
      csv += `hip,${report.totals.hip.toFixed(2)}\n`;
      csv += `ridge,${report.totals.ridge.toFixed(2)}\n`;
      csv += '\nFaceID,depth_plan_m,depth_surface_m,sheets_across,sheet_length_m,orientation\n';
      for(const fp of report.facesPlan){
        csv += `${fp.faceId},${fp.avgDepthPlanM.toFixed(2)},${fp.depthSurfaceM.toFixed(2)},${fp.sheetsAcross},${fp.sheetLengthRequired.toFixed(2)},${fp.orientation}\n`;
      }
      const blob = new Blob([csv], {type:'text/csv'});
      const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = 'roof_measurements.csv'; a.click();
    }
  }

  return (
    <div style={{display:'flex', height:'100vh', fontFamily:'Arial, Helvetica, sans-serif'}}>
      <div style={{width:480, padding:12, background:'#fafafa', borderRight:'1px solid #ddd', overflow:'auto'}}>
        <h2>Roofing Measurer — Final V3</h2>
        <div><label>Upload satellite image: <input type="file" accept="image/*" onChange={handleImage} /></label></div>
        <div style={{marginTop:10}}>
          <strong>Scale</strong>
          <p>Click two points on the image that correspond to the known distance (scale bar). Then enter the real-world distance (meters) and click Apply.</p>
          <div><button onClick={()=>{ setScalePts([]); setPxPerMeter(null); setReport(null); alert('Scale reset') }}>Reset Scale</button></div>
          <div style={{marginTop:6}}><label>Real distance (m): <input type="number" value={realScale} step="0.01" onChange={e=>setRealScale(parseFloat(e.target.value)||0)} /></label><button style={{marginLeft:8}} onClick={()=>{ if(scalePts.length===2){ const d = distance(scalePts[0], scalePts[1]); setPxPerMeter(d/realScale); alert('Scale applied: ' + (d/realScale).toFixed(2) + ' px/m'); } else alert('Click two points first'); }}>Apply</button></div>
        </div>
        <div style={{marginTop:10}}><label>Roof pitch (deg): <input type="number" value={pitch} onChange={e=>setPitch(parseFloat(e.target.value)||0)} /></label></div>
        <div style={{marginTop:10}}><label>Sheet cover width (m): <input type="number" value={sheetCover} step="0.01" onChange={e=>setSheetCover(parseFloat(e.target.value)||0)} /></label></div>
        <div style={{marginTop:10}}>
          <button onClick={autoDetect} disabled={!cvReady || !imageSrc}>{processing ? 'Processing...' : 'Auto Detect Roof (OpenCV.js)'}</button>
          <button style={{marginLeft:8}} onClick={()=>{ if(faces.length>0 && edges.length>0) computeReport(edges, faces); else alert('No detection yet'); }}>Compute Report</button>
        </div>
        <div style={{marginTop:10}}><button onClick={exportResults}>Export Annotated Image + CSV</button></div>
        <div style={{marginTop:12}}>
          <h3>Report</h3>
          {report ? (
            <div>
              <p><strong>Total sheets (rounded up; trim on site):</strong> {report.totalSheets}</p>
              <table style={{borderCollapse:'collapse'}}><tbody>
                <tr><td style={{border:'1px solid #ccc', padding:6}}>Eaves total (m)</td><td style={{border:'1px solid #ccc', padding:6}}>{report.totals.eave.toFixed(2)}</td></tr>
                <tr><td style={{border:'1px solid #ccc', padding:6}}>Valleys total (m)</td><td style={{border:'1px solid #ccc', padding:6}}>{report.totals.valley.toFixed(2)}</td></tr>
                <tr><td style={{border:'1px solid #ccc', padding:6}}>Hips total (m)</td><td style={{border:'1px solid #ccc', padding:6}}>{report.totals.hip.toFixed(2)}</td></tr>
                <tr><td style={{border:'1px solid #ccc', padding:6}}>Ridges total (m)</td><td style={{border:'1px solid #ccc', padding:6}}>{report.totals.ridge.toFixed(2)}</td></tr>
              </tbody></table>
              <h4>Faces</h4>
              <table style={{borderCollapse:'collapse'}}><thead><tr><th style={{border:'1px solid #ccc', padding:6}}>Face</th><th style={{border:'1px solid #ccc', padding:6}}>depth plan (m)</th><th style={{border:'1px solid #ccc', padding:6}}>depth surface (m)</th><th style={{border:'1px solid #ccc', padding:6}}>sheets across</th><th style={{border:'1px solid #ccc', padding:6}}>sheet length (m)</th><th style={{border:'1px solid #ccc', padding:6}}>orientation</th></tr></thead><tbody>
                {report.facesPlan.map(fp=> <tr key={fp.faceId}><td style={{border:'1px solid #ccc', padding:6}}>{fp.faceId}</td><td style={{border:'1px solid #ccc', padding:6}}>{fp.avgDepthPlanM.toFixed(2)}</td><td style={{border:'1px solid #ccc', padding:6}}>{fp.depthSurfaceM.toFixed(2)}</td><td style={{border:'1px solid #ccc', padding:6}}>{fp.sheetsAcross}</td><td style={{border:'1px solid #ccc', padding:6}}>{fp.sheetLengthRequired.toFixed(2)}</td><td style={{border:'1px solid #ccc', padding:6}}>{fp.orientation}</td></tr>)}
              </tbody></table>
              <h4>Offcut reuse pairs</h4>
              <ul>{report.reusePairs.length ? report.reusePairs.map((r,i)=> <li key={i}>Face {r.a} ↔ Face {r.b} — width {r.width.toFixed(2)} m, length {r.length.toFixed(2)} m</li>) : <li>No viable offcut pairs found</li>}</ul>
            </div>
          ) : <div>No report yet</div>}
        </div>
      </div>
      <div style={{flex:1, display:'flex', alignItems:'center', justifyContent:'center'}}>
        <canvas ref={canvasRef} onClick={canvasClick} style={{maxWidth:'100%', maxHeight:'100%', border:'1px solid #aaa'}}></canvas>
      </div>
    </div>
  );
}
