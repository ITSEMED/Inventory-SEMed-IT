"use client";

import { useEffect, useRef } from "react";

/**
 * VelarisField — พื้นหลัง WebGL แบบ layered simplex noise (ทำตามสเปกของ Velaris ที่ 21st.dev
 * แต่เขียนเองแทนการก๊อปคอมโพเนนต์มาตรง ๆ ด้วยเหตุผล 3 ข้อ)
 *
 *   1. ของเดิมพ่วง vignette + film grain มาในตัว แต่หน้า portal มีทั้งสองอย่างอยู่แล้ว
 *      (`.vignette` ชั้นเดียวคลุมทั้งเวที และ `.grain` ที่วัดคอนทราสต์หลังใส่แล้ว) ซ้อนสอง grain
 *      คนละสเกลจะเกิดลายมัวเร่ — ที่นี่จึงทำเป็น prop ปิดไว้เป็นค่าเริ่มต้น
 *   2. ต้องหรี่ความเร็วลงได้ถึง 0 (นิ่งสนิท) เพื่อเทียบกับของเดิมที่เป็น gradient นิ่ง และเพื่อรองรับ
 *      `prefers-reduced-motion` โดยยัง "มีภาพ" อยู่ ไม่ใช่หายไปทั้งชั้น
 *   3. ต้องคืน WebGL context ได้จริงตอนปิด (ดู cleanup ท้ายไฟล์) — prototype นี้มีสวิตช์เปิด/ปิด
 *      ถ้าปล่อย context ค้างทุกครั้งที่สลับ จะชนเพดาน context ของเบราว์เซอร์ (~8-16) ภายในไม่กี่คลิก
 *
 * ไม่มี dependency เพิ่ม — WebGL ดิบ ไม่ใช้ three.js
 */

export type VelarisPalette = {
  /** สีพื้นที่มืดที่สุด = ฐานของซีก */
  base: [number, number, number];
  /** สีชั้นกลาง */
  mid: [number, number, number];
  /** สีชั้นสว่าง */
  lift: [number, number, number];
  /** สีไฮไลต์ ใช้น้อยมาก — เป็นตัวบอกว่าซีกนี้คือระบบไหน */
  accent: [number, number, number];
  /** จุดที่แสงตกหนักสุด (0-1, y นับจากล่าง) ให้ตรงกับ radial-gradient ของ `.art` เดิม */
  focus: [number, number];
};

/**
 * ลักษณะการเคลื่อนไหวของซีกหนึ่ง — **ต้องตั้งให้สองซีกไม่ซ้ำกัน**
 *
 * ถ้าสองซีกใช้ค่าชุดเดียวกัน จะได้ภาพเดียวกันเป๊ะทุกเฟรม ต่างกันแค่สีที่ทาทับ ซึ่งอ่านเป็น
 * "ก๊อปมาวางสองที" ทันที (ผู้ใช้ทักจุดนี้เองตอนเห็นของจริง) — หน้านี้ทั้งหน้าออกแบบมาเพื่อหลีก
 * ความเป็นกระจกเงาอยู่แล้ว (คอลัมน์กว้างไม่เท่ากัน หัวข้อสลับน้ำหนักบรรทัด ลายพื้นคนละชนิด)
 * ชั้นนี้จึงต้องเข้าพวกด้วย
 */
export type VelarisMotion = {
  /** ทิศที่ผืนลายไหลไป (หน่วยเดียวกับพิกัด shader) — ให้สองซีกสวนทางกันตามแกน x */
  drift: [number, number];
  /** -1 = พลิกกระจกตามแกน x เพื่อให้รูปทรงของลายไม่ซ้ำกับอีกซีก */
  flipX: number;
  /** ย้ายไปคนละบริเวณของผืน noise — กันไม่ให้รูปทรงชุดเดียวกันโผล่ทั้งสองฝั่ง */
  seed: number;
  /** -1 = ลายคลี่ตัวย้อนทาง ทำให้จังหวะภายในของสองซีกไม่ตรงกันด้วย ไม่ใช่แค่ทิศไหล */
  timeDir: number;
};

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

/**
 * simplex noise 3 มิติของ Ashima / Stefan Gustavson (webgl-noise, MIT)
 * ใช้ 3 มิติไม่ใช่ 2 เพราะมิติที่สามคือเวลา — ทำให้ลายไหลต่อเนื่อง ไม่ใช่เลื่อนลายเดิมไปเรื่อย ๆ
 */
const SNOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const FRAG = `precision highp float;
uniform vec2 uRes;uniform float uTime;uniform float uIntensity;uniform float uGrain;uniform float uVig;
uniform vec3 uBase;uniform vec3 uMid;uniform vec3 uLift;uniform vec3 uAccent;uniform vec2 uFocus;
uniform vec2 uDrift;uniform float uFlipX;uniform float uSeed;uniform float uTimeDir;
${SNOISE}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  /* หารด้วย y ทั้งคู่ เพื่อไม่ให้ลายถูกยืดตามสัดส่วนจอ (จอ ultra-wide จะเห็นเป็นริ้วทันทีถ้าหารด้วย uRes) */
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  /* พลิกกระจกตามแกน x — รูปทรงของลายจะไม่ซ้ำกับอีกซีกแม้จะสุ่มจากผืนเดียวกัน */
  p.x*=uFlipX;

  /* สองอย่างนี้คือหัวใจของ "ทำไมเมื่อก่อนแทบไม่เห็นว่าขยับ":
       uDrift = เลื่อนทั้งผืนลายไปเรื่อย ๆ (ของเดิมลายอยู่กับที่ แค่คลี่ตัวตามเวลา ตาจับแทบไม่ได้)
       uTimeDir = ทิศการคลี่ตัว ให้สองซีกเดินคนละทาง จังหวะภายในจึงไม่ตรงกันด้วย ไม่ใช่แค่ทิศไหล
     ทั้งคู่คูณด้วย uTime ซึ่งสะสมตาม speed อยู่แล้ว — เลื่อนสไลเดอร์ความเร็วคุมได้ทั้งสองอย่างพร้อมกัน */
  vec2 fl=uDrift*uTime;
  float t=uTime*uTimeDir;

  /* domain warp: เอาผลของชั้นหยาบไปบิดพิกัดของชั้นละเอียด — นี่คือสิ่งที่ทำให้ดูเป็นของไหล
     ไม่ใช่ noise สามชั้นบวกกันเฉย ๆ ซึ่งออกมาเป็นลายเมฆแบน ๆ */
  float n1=snoise(vec3(p*1.25+fl,t*.90+uSeed));
  float n2=snoise(vec3(p*2.60+fl*1.6+n1*.45,t*.55+3.7+uSeed));
  float n3=snoise(vec3(p*5.10+fl*2.3+n2*.30,t*.33+11.2+uSeed));
  float m=(n1*.55+n2*.30+n3*.15)*.5+.5;

  vec3 col=mix(uBase,uMid,smoothstep(.16,.56,m));
  /* ช่วงไล่สีแคบลงจากเดิม (.54-.88 → .52-.78) — ของเดิมไล่กว้างจนขอบระหว่างสว่าง/มืดนุ่มเกินไป
     พอมันเลื่อนผ่านตาเลยไม่รับรู้ว่ามีอะไรขยับ ขอบที่คมขึ้นคือสิ่งที่ทำให้ "เห็น" การเคลื่อนไหว
     โดยไม่ต้องเพิ่มความสว่างรวม (ซึ่งจะไปกินคอนทราสต์ของตัวหนังสือ) */
  col=mix(col,uLift,smoothstep(.52,.78,m)*uIntensity);
  /* ไฮไลต์ยกกำลัง = โผล่เฉพาะยอดคลื่นจริง ๆ ไม่ฉาบทั่วทั้งผืน */
  col=mix(col,uAccent,pow(smoothstep(.70,.94,m),1.5)*uIntensity*.9);

  /* เส้นสันคลื่น (ridge) — แถบบางตรงที่ noise ตัดศูนย์พอดี ไหลไปตาม uDrift เห็นชัดว่าเป็นของที่
     "วิ่งผ่าน" ไม่ใช่ก้อนเมฆที่พองยุบอยู่กับที่ บางมากจนไม่ยกความสว่างเฉลี่ยของพื้นหลัง */
  float ridge=pow(1.-abs(n2),9.);
  col+=uAccent*ridge*.16*uIntensity;

  /* แสงตกจุดเดียวให้ตรงกับ radial-gradient ของ .art เดิม — สลับเปิด/ปิดแล้วจุดสว่างจะไม่ย้ายที่ */
  float d=distance(uv,uFocus);
  col+=uAccent*exp(-d*d*3.2)*.30*uIntensity*(.55+.45*m);

  /* สองอันนี้ปิดเป็นค่าเริ่มต้น (uGrain/uVig = 0) เพราะหน้า portal มีของตัวเองอยู่แล้ว */
  col*=mix(1.,smoothstep(1.15,.25,distance(uv,vec2(.5))),uVig);
  float g=fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5453);
  col+=(g-.5)*uGrain;

  gl_FragColor=vec4(col,1.);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error("velaris shader:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function VelarisField({
  palette,
  motion,
  speed = 0.05,
  intensity = 1,
  grain = 0,
  vignette = 0,
  className,
}: {
  palette: VelarisPalette;
  motion: VelarisMotion;
  /** หน่วยคือ "เวลาใน shader ต่อวินาทีจริง" — 0 = ภาพนิ่งสนิท (ยังวาด 1 เฟรม ไม่ใช่จอว่าง) */
  speed?: number;
  intensity?: number;
  grain?: number;
  vignette?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  /** อ่านค่าล่าสุดจาก ref ในลูป แทนการ re-init WebGL ใหม่ทุกครั้งที่ผู้ใช้ลากสไลเดอร์ */
  const live = useRef({ speed, intensity, grain, vignette, palette, motion });
  /* เขียนใน effect ไม่ใช่ตอน render — เขียน ref ระหว่าง render ทำให้ผลไม่แน่นอนใน concurrent mode
     ไม่ใส่ dependency array โดยตั้งใจ: ต้องซิงก์ทุกครั้งที่ค่าเปลี่ยน และค่าที่อ่านคือ prop ล้วน */
  useEffect(() => {
    live.current = { speed, intensity, grain, vignette, palette, motion };
  });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    /* DPR เพดาน 1.5 — shader นี้เป็น fill-rate bound ล้วน ที่ DPR 3 บนมือถือคือวาดพิกเซลมากกว่า
       ขนาด CSS 9 เท่า โดยที่ตาแยกความต่างของ noise ไม่ออกอยู่ดี */
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    /* ---- ตั้ง WebGL แบบ "รอจนกว่าจะถูกมองเห็นจริง" ----
       หน้า portal เป็น server component จึงเลือกไม่ได้ว่าจะวาง canvas ชุดไหน ต้องวางทั้ง 2 ชุด
       (ชุดบนเวทีสำหรับจอกว้าง + ชุดในตัวลิงก์สำหรับจอแคบ) แล้วปล่อยให้ media query ซ่อนชุดที่ไม่ใช้
       ถ้าสร้าง context ทันทีตอน mount จะได้ context ที่ไม่มีใครเห็น 2 อันฟรี ๆ ทุกครั้ง
       ResizeObserver รายงานขนาด 0×0 ให้ element ที่ถูก display:none — ใช้เป็นสัญญาณได้ตรง ๆ
       ผลคือ: เห็นเมื่อไรค่อยสร้าง · ถูกซ่อนเมื่อไรหยุดลูป (แต่ยังถือ context ไว้ เผื่อกลับมาเห็นอีก
       ตอนผู้ใช้ลากขอบหน้าต่างข้ามจุด 901px) */
    let gl: WebGLRenderingContext | null = null;
    let prog: WebGLProgram | null = null;
    let vs: WebGLShader | null = null;
    let fs: WebGLShader | null = null;
    let buf: WebGLBuffer | null = null;
    let uni: Record<string, WebGLUniformLocation | null> = {};
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = performance.now();
    let t = 0;
    /** ถูกซ่อนอยู่ไหม — ทั้งจาก display:none (ขนาด 0) และจากแท็บที่ไม่ได้เปิดอยู่ */
    let sized = false;

    const init = () => {
      const ctx = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false });
      if (!ctx) return false;
      vs = compile(ctx, ctx.VERTEX_SHADER, VERT);
      fs = compile(ctx, ctx.FRAGMENT_SHADER, FRAG);
      if (!vs || !fs) return false;
      prog = ctx.createProgram();
      if (!prog) return false;
      ctx.attachShader(prog, vs);
      ctx.attachShader(prog, fs);
      ctx.linkProgram(prog);
      ctx.useProgram(prog);

      buf = ctx.createBuffer();
      ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
      ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
      const loc = ctx.getAttribLocation(prog, "p");
      ctx.enableVertexAttribArray(loc);
      ctx.vertexAttribPointer(loc, 2, ctx.FLOAT, false, 0, 0);

      uni = Object.fromEntries(
        ["uRes", "uTime", "uIntensity", "uGrain", "uVig", "uBase", "uMid", "uLift", "uAccent", "uFocus",
          "uDrift", "uFlipX", "uSeed", "uTimeDir"].map((n) => [n, ctx.getUniformLocation(prog!, n)])
      );
      gl = ctx;
      return true;
    };

    const draw = (now: number) => {
      raf = 0;
      if (!gl) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const s = live.current;
      /* ผู้ใช้ที่ขอลดการเคลื่อนไหว = หยุดเวลา แต่ยังวาดภาพนิ่งให้เห็น */
      t += reduce.matches ? 0 : dt * s.speed;

      const uRes = uni.uRes, uTime = uni.uTime, uInt = uni.uIntensity, uGrain = uni.uGrain,
        uVig = uni.uVig, uBase = uni.uBase, uMid = uni.uMid, uLift = uni.uLift,
        uAccent = uni.uAccent, uFocus = uni.uFocus, uDrift = uni.uDrift,
        uFlipX = uni.uFlipX, uSeed = uni.uSeed, uTimeDir = uni.uTimeDir;

      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uInt, s.intensity);
      gl.uniform1f(uGrain, s.grain);
      gl.uniform1f(uVig, s.vignette);
      gl.uniform3fv(uBase, s.palette.base);
      gl.uniform3fv(uMid, s.palette.mid);
      gl.uniform3fv(uLift, s.palette.lift);
      gl.uniform3fv(uAccent, s.palette.accent);
      gl.uniform2fv(uFocus, s.palette.focus);
      gl.uniform2fv(uDrift, s.motion.drift);
      gl.uniform1f(uFlipX, s.motion.flipX);
      gl.uniform1f(uSeed, s.motion.seed);
      gl.uniform1f(uTimeDir, s.motion.timeDir);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (sized && !document.hidden) raf = requestAnimationFrame(draw);
    };

    /** เริ่มลูปเฉพาะตอนที่ "มีขนาดจริง + แท็บเปิดอยู่ + ยังไม่มีลูปวิ่งอยู่" */
    const start = () => {
      if (raf || !sized || document.hidden || !gl) return;
      last = performance.now();
      raf = requestAnimationFrame(draw);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const ro = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      const nw = Math.round(r.width * dpr);
      const nh = Math.round(r.height * dpr);
      sized = nw > 0 && nh > 0;
      if (!sized) {
        stop();
        return;
      }
      /* สร้าง context ครั้งแรกที่ถูกมองเห็นเท่านั้น — ถ้าสร้างไม่สำเร็จ (เครื่องไม่รองรับ WebGL
         หรือ context หมดโควตา) ก็ปล่อยว่างไว้ ผู้ใช้จะเห็น gradient เดิมที่อยู่ข้างหลังแทน
         ไม่มีจอดำ ไม่มี error ให้ผู้ใช้เห็น */
      if (!gl && !init()) {
        ro.disconnect();
        return;
      }
      if (nw !== w || nh !== h) {
        w = nw;
        h = nh;
        canvas.width = w;
        canvas.height = h;
        gl!.viewport(0, 0, w, h);
      }
      start();
    });
    ro.observe(canvas);

    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      ro.disconnect();
      stop();
      if (!gl) return;
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
      /* สั่งปล่อย context จริง ๆ ตอนถูกถอดออก การ unmount เฉย ๆ ไม่พอ เบราว์เซอร์จะถือ context ไว้
         จนกว่า GC จะทำงาน ซึ่งอาจชนเพดาน (~8-16) ถ้าผู้ใช้สลับสวิตช์รัว ๆ

         แต่ต้องเช็ค `isConnected` ใน setTimeout ก่อนเสมอ ห้ามเรียกตรงนี้ทันที — React Strict Mode
         ตอน dev จะ mount → unmount → mount ซ้ำ **บน canvas ตัวเดิม** ถ้าฆ่า context ไปเลย
         รอบที่สองจะได้ context ที่ตายแล้ว แล้ว `compileShader` จะล้มทุกตัวเงียบ ๆ โดยที่
         `getShaderInfoLog()` คืน null (ไม่มีข้อความบอกสาเหตุเลย) — เจอจริงตอนทดสอบเบราว์เซอร์
         ครั้งแรก: shader ตัวเดียวกันคอมไพล์ผ่านสนิทเมื่อทดสอบแยก แต่ล้มทุกครั้งในหน้าจริง
         พอถึงคิว timeout: ถอดจริง = canvas หลุด DOM แล้ว → ปล่อย · StrictMode = ยังอยู่ → ข้าม */
      const ctx = gl;
      setTimeout(() => {
        if (!canvas.isConnected) ctx.getExtension("WEBGL_lose_context")?.loseContext();
      }, 0);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden />;
}

/** ให้ตรงกับ `.half-daily .art` เดิม: radial ม่วงอินดิโกที่ 30% 20% บนฐาน #0b1022 → #070912 */
export const DAILY_PALETTE: VelarisPalette = {
  base: [0.024, 0.031, 0.058],
  mid: [0.043, 0.063, 0.133],
  lift: [0.086, 0.114, 0.259],
  accent: [0.259, 0.267, 0.702],
  focus: [0.3, 0.8],
};

/** ให้ตรงกับ `.half-inv .art` เดิม: radial เขียวมรกตที่ 70% 25% บนฐาน #05130d → #040a08 */
export const INVENTORY_PALETTE: VelarisPalette = {
  base: [0.016, 0.039, 0.031],
  mid: [0.02, 0.075, 0.051],
  lift: [0.039, 0.153, 0.114],
  accent: [0.043, 0.573, 0.404],
  focus: [0.7, 0.75],
};

/* ---- การเคลื่อนไหวของสองซีก: ตั้งให้ "สวนทางกัน" ทั้ง 4 แกน ----
   ทิศไหล ตรงข้าม · รูปทรง พลิกกระจก · บริเวณที่สุ่ม คนละที่ · ทิศเวลา เดินคนละทาง
   ทั้งสี่อย่างรวมกันทำให้สองซีก "ไม่มีทาง" ดูเหมือนภาพเดียวกันสองสีได้อีก
   ค่า y เล็กกว่า x มาก — ตั้งใจให้อ่านเป็นการไหลตามแนวนอนเป็นหลัก ไม่ใช่ลอยขึ้นลงมั่ว ๆ */

/** ซีกซ้าย (Daily) — ไหลออกทางขวา เข้าหารอยต่อกลางจอ */
export const DAILY_MOTION: VelarisMotion = {
  drift: [0.085, 0.022],
  flipX: 1,
  seed: 0,
  timeDir: 1,
};

/** ซีกขวา (Inventory) — ไหลออกทางซ้าย สวนกับซีกซ้ายพอดี และคลี่ตัวย้อนทาง */
export const INVENTORY_MOTION: VelarisMotion = {
  drift: [-0.085, -0.022],
  flipX: -1,
  seed: 37.4,
  timeDir: -1,
};
