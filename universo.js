function createWorld(holder, wake) {
  const T = THREE
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.autoClear = false
  holder.append(renderer.domElement)
  const camera = new T.PerspectiveCamera(43, 1, 0.002, 40)
  const world = new T.Scene()
  const uniforms = {
    clock: { value: 0 },
    zoom: { value: 0 },
    show: { value: 1 },
    nearMap: { value: 0 },
    head: { value: 0 },
    photos: { value: 0 },
    flow: { value: 0 },
    phase: { value: 0 },
    slide: { value: 0 },
    stars: { value: 1 },
    tint: { value: new T.Color() },
    resolution: { value: new T.Vector2() },
    offset: { value: new T.Vector2() },
  }
  const atlas = new T.TextureLoader()
  for (const [i, key] of ['surface', 'clouds', 'region'].entries()) {
    const map = atlas.load(mapas[i], wake)
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    uniforms[key] = { value: map }
  }
  const geom = new T.SphereGeometry(1, 240, 144)
  const sphere = new T.Mesh(
    geom,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 vUv;
      varying vec3 normalV,eye;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vUv=uv; normalV=normalMatrix*normal; eye=-mv.xyz;
        gl_Position=projectionMatrix*mv;
      }`,
      fragmentShader: `
      uniform sampler2D surface, clouds, region;
      uniform float clock, show, zoom, nearMap;
      varying vec2 vUv;
      varying vec3 normalV,eye;
      void main(){
        vec3 n=normalize(normalV);
        float view=max(0.,dot(n,normalize(eye)));
        float rim=pow(1.-view,3.);
        vec3 sun=normalize(vec3(.36,.91,-.29+zoom*.99));
        float light=dot(sun,n);
        vec3 day=texture2D(surface,vUv).rgb;
        vec2 ll=(vUv-.5)*vec2(360.,180.);
        vec2 reg=(ll-vec2(-107.,16.))/vec2(16.,12.);
        vec2 edge=min(reg,1.-reg);
        float inMap=smoothstep(.002,.18,min(edge.x,edge.y))*nearMap;
        vec3 detail=texture2D(region,clamp(reg,0.,1.)).rgb;
        detail=mix(detail,vec3(dot(detail,vec3(.23,.61,.16))),.18);
        day=mix(day,detail*1.45,inMap);
        float cloud=texture2D(clouds,vec2(fract(vUv.x+clock*.00085),vUv.y)).r;
        day=mix(day,vec3(.95,.86,.81),cloud*(1.-nearMap)*.78);
        vec3 night=vec3(.035,.038,.092)+day*vec3(.11,.12,.16);
        vec3 dusk=vec3(1.,.61,.38)*pow(max(light,0.),3.)*.32;
        vec3 col=mix(night,day*vec3(1.08,.93,.89)+dusk,smoothstep(-.1,.9,light));
        col+=mix(vec3(.42,.55,.92),vec3(1.,.63,.37),smoothstep(.22,.82,light))*rim;
        col+=vec3(1.,.66,.5)*pow(max(light,0.),7.)*pow(1.-view,1.45);
        col=mix(col,col*vec3(.66,.85,.84)+vec3(.033,.044,.085),nearMap);
        gl_FragColor=vec4(col,show);
      }`,
    }),
  )
  sphere.renderOrder = 1
  world.add(sphere)
  const aura = new T.Mesh(
    geom,
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec3 n,eye;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal;eye=-p.xyz;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `
      varying vec3 n,eye;uniform float show;
      void main(){
        vec3 N=normalize(n);
        float k=abs(dot(N,normalize(eye)));
        float sun=smoothstep(-.2,.94,dot(N,normalize(vec3(.37,.92,0.))));
        float glow=pow(smoothstep(0.,.5,k),3.);
        gl_FragColor=vec4(mix(vec3(.32,.51,1.),vec3(1.,.46,.28),sun),glow*show*(.4+.65*sun));
      }`,
    }),
  )
  aura.scale.setScalar(1.134)
  aura.renderOrder = 0
  world.add(aura)

  // Los dos flujos se proyectan con profundidades distintas. La fase depende del scroll.
  function dust(count, wind) {
    const geo = new T.BufferGeometry(),
      data = new Float32Array(count * 3)
    for (let i = 0; i < data.length; i++) data[i] = Math.random()
    geo.setAttribute('position', new T.BufferAttribute(data, 3))
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: T.AdditiveBlending,
      uniforms,
      defines: { WIND: wind ? 1 : 0 },
      vertexShader: `
        uniform float clock,flow,phase,slide,head,stars,photos;
        uniform vec2 resolution, offset;
        uniform vec3 tint;
        varying vec4 color;
        void main(){
          float t=clock;
          float a=position.x;
          float b=position.y;
          float c=position.z;
          float ratio=resolution.y/900.;
          vec2 p;
          float scale;
          #if WIND
            float branch=step(.52,c);
            float v=fract(a+t*(.008+b*.002)+phase*.022);
            float x=v*2.4-1.2;
            float swirl=x*2.72+t*.15+phase*.67;
            float center=sin(swirl)*.51-x*.49+.22*cos(x*3.7+slide*1.3);
            float w=.022+.33*pow(.5+.5*cos(x*5.+phase),2.);
            float filament=sin(swirl*1.1+c*4.)*.13;
            float y=center+filament+pow(abs(2.*b-1.),3.)*sign(b-.5)*w;
            y=mix(y,y*.72-.44,head);
            y+=branch*(.22*sin(swirl+1.)+.05)+.031*sin(8.*x+6.*c+t*.3);
            p=vec2(x,y)+offset*.07;
            float brightness=.26+.53*pow(b,5.)+.38*pow(c,6.);
            float pulse=pow(max(0.,cos(v*6.283-t*.35+phase)),5.);
            color=vec4(mix(vec3(.76,.52,.88),tint,.33+.67*c),flow*brightness*(.84+pulse));
            scale=1.+2.9*pow(c,6.)+4.*pow(b,30.);
          #else
            float z=fract(c-phase*.035);
            p=(vec2(a,b)-.5)*2.2/(.4+z*.65);
            p+=offset*(1.-z)*.1+vec2(.015*sin(t*.25+77.*b),.01*cos(t*.23+a*33.));
            p.x+=.04*sin(phase+c*8.);
            float twinkle=.55+.45*sin(t*(.36+2.*b)+a*125.);
            color=vec4(mix(vec3(.64,.77,1.),vec3(1.,.78,.55),b),stars*(.3+twinkle*.7)*smoothstep(0.,.15,z)*(1.-smoothstep(.91,1.,z)));
            scale=1.1+2.2*pow(a,6.)+pow(b,19.)*4.;
          #endif
          gl_Position=vec4(p,0.,1.);
          gl_PointSize=max(1.,scale*clamp(ratio,.85,2.));
        }`,
      fragmentShader: `
        varying vec4 color;
        void main(){
          float d=length(gl_PointCoord-.5)*2.;
          float alpha=(1.-smoothstep(0.,.94,d))*(.43+.57*(1.-smoothstep(.04,.4,d)));
          gl_FragColor=vec4(color.rgb,color.a*alpha);
        }`,
    })
    const points = new T.Points(geo, mat)
    points.renderOrder = wind ? 2 : -1
    points.frustumCulled = false
    world.add(points)
  }
  dust(2300, false)
  dust(21500, true)
  function resize(w, h) {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65, Math.sqrt(2450000 / (w * h))))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.getDrawingBufferSize(uniforms.resolution.value)
  }
  function paint(s) {
    const U = uniforms
    for (const key of [
      'clock',
      'zoom',
      'show',
      'nearMap',
      'head',
      'photos',
      'flow',
      'phase',
      'slide',
      'stars',
    ])
      U[key].value = s[key]
    U.tint.value.setRGB(...s.tint)
    U.offset.value.set(s.mx, s.my)
    sphere.visible = s.show > 0.002
    aura.visible = sphere.visible && s.distance > 1.42
    if (sphere.visible) {
      camera.position.z = s.distance
      const deg = Math.PI / 180
      sphere.rotation.set(s.lat * deg, (-90 - s.lon) * deg, 0, 'XYZ')
      sphere.position.y = s.y
      aura.position.y = s.y
    }
    renderer.clear()
    renderer.render(world, camera)
  }
  return { resize, paint }
}
