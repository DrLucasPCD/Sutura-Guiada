import {useEffect,useRef,useState,type RefObject} from "react";
import type {PoseLandmarker} from "@mediapipe/tasks-vision";
import {measurePosture,medianBaseline,type Posture} from "./lib/posture";
import "./posture.css";

const labels = { shoulders:"Linha dos ombros",torso:"Inclinação do tronco",leftElbow:"Cotovelo esquerdo",rightElbow:"Cotovelo direito" };
export default function PostureFeedback({video,ready,source}:{video:RefObject<HTMLVideoElement|null>;ready:boolean;source:string}){
  const [enabled,enable]=useState(false);
  const [status,setStatus]=useState("Recurso opcional, desligado.");
  const [current,setCurrent]=useState<Posture|null>(null);
  const [baseline,setBaseline]=useState<Posture|null>(null);
  const [count,setCount]=useState<number|null>(null);
  const samples=useRef<Posture[]|null>(null);
  function reset(){ samples.current=null;setBaseline(null);setCurrent(null);setCount(null); }
  useEffect(()=>{
    if(!ready||!enabled)return;
    let cancelled=false, model:PoseLandmarker|undefined, timer:number|undefined, recent=-1;
    async function start(){
      setStatus("Preparando o modelo local de postura…");
      try{
        const {FilesetResolver,PoseLandmarker}=await import("@mediapipe/tasks-vision");
        const files=await FilesetResolver.forVisionTasks("/models/posture-wasm-v1");
        if(cancelled)return;
        const loaded=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:"/models/pose-lite-v1.task",delegate:"CPU"},runningMode:"VIDEO",numPoses:1,minPoseDetectionConfidence:.6,minPosePresenceConfidence:.6,minTrackingConfidence:.6});
        if(cancelled){loaded.close();return;}
        model=loaded;
        function sample(){
          if(cancelled||!model)return;
          const v=video.current;
          if(!document.hidden&&v&&v.readyState>=2&&v.videoHeight&&v.currentTime!==recent){
            recent=v.currentTime;
            try{
              const result=model.detectForVideo(v,performance.now());
              const reading=measurePosture(result.landmarks[0]??[],v.videoWidth/v.videoHeight);
              setCurrent(reading);
              setStatus(reading?"Ombros visíveis. Compare com sua própria referência.":"Ombros não observáveis. Se quiser, amplie o enquadramento.");
              if(samples.current&&reading){
                samples.current.push(reading);setCount(samples.current.length);
                if(samples.current.length>=8){setBaseline(medianBaseline(samples.current));samples.current=null;setCount(null);}
              }else if(samples.current?.length){samples.current=[];setCount(0);}
            }catch{
              setCurrent(null);setStatus("Não foi possível analisar esse quadro. Tente desativar e reativar.");
            }
          }
          timer=window.setTimeout(sample,280);
        }
        sample();
      }catch{if(!cancelled)setStatus("Análise de postura indisponível neste navegador. O treino normal continua.");}
    }
    void start();
    return()=>{cancelled=true;window.clearTimeout(timer);model?.close();};
  },[enabled,ready,source,video]);
  return <section className="posture-panel" aria-label="Postura no treino">
    <h3>Postura no treino</h3>
    <p>Compare com a sua posição confortável. Se quiser usar este modo, mantenha a câmera estável de frente, com os ombros no quadro. Pode treinar sentado. Se isso tirar as mãos do quadro, use a análise separadamente.</p>
    <button type="button" className="button" aria-pressed={enabled} disabled={!ready&&!enabled} onClick={()=>{reset();enable(!enabled);if(enabled)setStatus("Recurso opcional, desligado.");}}>{enabled?"Desativar postura":"Ativar postura"}</button>
    {enabled&&<><p role="status">{ready?status:"Aguardando câmera."}</p>
    <button type="button" className="button" disabled={!ready||!current||count!==null} onClick={()=>{samples.current=[];setCount(0);setBaseline(null);}}>Definir minha referência</button>
    {count!==null&&<p role="status">Mantenha sua posição confortável e os ombros visíveis: {count}/8.</p>}
    {ready&&current&&<dl>{(Object.keys(labels) as (keyof Posture)[]).map(key=>{
      const value=current[key], ref=baseline?.[key];
      return <div key={key}><dt>{labels[key]}</dt><dd>{value===undefined?"Não observável":ref===undefined?"Visível · sem referência":`${Math.round(Math.abs(value-ref))}° de diferença da referência`}</dd></div>;
    })}</dl>}</>}
    <small>Estimativa no plano da imagem, sem padrão ideal, nota ou diagnóstico. Processamento local; não salva nem envia imagens ou medidas de postura.</small>
  </section>;
}
