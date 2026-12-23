"""Generate Tersivo Field Kit. Original designs/meshes/keyframes, not from a stock collection.
Run: python3 tools/make-studio-pack.py. No dependencies, downloads, or Blender needed."""
import base64, json, math, struct
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/"assets/studio-pack"
class Kit:
    def __init__(self):
        self.binary=bytearray(); self.meshes={}; self.materials={}
        self.g=dict(asset={"version":"2.0","generator":"Tersivo Field Kit / procedural originals","copyright":"Copyright 2026 Tersivo contributors, MIT"},scene=0,scenes=[{'nodes':[]}],nodes=[],meshes=[],materials=[],accessors=[],bufferViews=[])
    def buf(self, rows, typ, limits=False):
        rows=[r if isinstance(r,(list,tuple)) else [r] for r in rows]
        offset=len(self.binary)
        for r in rows: self.binary.extend(struct.pack('<'+'f'*len(r),*r))
        view=len(self.g['bufferViews']);self.g['bufferViews'].append(dict(buffer=0,byteOffset=offset,byteLength=len(self.binary)-offset))
        a=dict(bufferView=view,componentType=5126,count=len(rows),type=typ)
        if limits: a.update(min=list(map(min,zip(*rows))),max=list(map(max,zip(*rows))))
        self.g['accessors'].append(a);return len(self.g['accessors'])-1
    def shape(self, rings, sides, color):
        key=(tuple((y,r) for y,r in rings),sides,color)
        if key in self.meshes:return self.meshes[key]
        if color not in self.materials:
            self.materials[color]=len(self.g['materials'])
            rgb=[int(color[i:i+2],16)/255 for i in (0,2,4)]
            linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
            self.g['materials'].append(dict(name='#'+color,pbrMetallicRoughness=dict(baseColorFactor=[*linear,1],metallicFactor=.12,roughnessFactor=.65)))
        verts=[]; norms=[]
        def point(i,y,r):
            angle=2*math.pi*i/sides+math.pi/sides
            return [r*math.cos(angle),y,r*math.sin(angle)]
        def tri(a,b,c):
            u=[q-p for p,q in zip(a,b)]; v=[q-p for p,q in zip(a,c)]
            n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]; d=math.hypot(*n)
            if d<1.e-9:return
            verts.extend([a,b,c]);norms.extend([[k/d for k in n]]*3)
        for i in range(sides):
            for (y,r),(z,s) in zip(rings,rings[1:]):
                a,b,c,d=point(i,y,r),point(i+1,y,r),point(i+1,z,s),point(i,z,s)
                tri(a,d,b);tri(b,d,c)
            y,r=rings[0];tri([0,y,0],point(i,y,r),point(i+1,y,r))
            y,r=rings[-1];tri([0,y,0],point(i+1,y,r),point(i,y,r))
        mesh=len(self.g['meshes']);self.g['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=self.buf(verts,'VEC3',True),NORMAL=self.buf(norms,'VEC3')),material=self.materials[color])]))
        self.meshes[key]=mesh;return mesh
    def node(self,name,mesh=None,p=None,s=None,r=None,parent=None):
        n={'name':name}
        for k,v in [('mesh',mesh),('translation',p),('scale',s),('rotation',r)]:
            if v is not None:n[k]=v
        id=len(self.g['nodes']);self.g['nodes'].append(n)
        if parent is None:self.g['scenes'][0]['nodes'].append(id)
        else:self.g['nodes'][parent].setdefault('children',[]).append(id)
        return id
    def anim(self,name,id,axis,angles,duration):
        times=[i*duration/(len(angles)-1) for i in range(len(angles))]
        values=[quat(axis,v) for v in angles];self.g.setdefault('animations',[]).append(dict(name=name,samplers=[dict(input=self.buf(times,'SCALAR',True),output=self.buf(values,'VEC4'),interpolation='LINEAR')],channels=[dict(sampler=0,target=dict(node=id,path='rotation'))]))
    def save(self,name):
        self.g['buffers']=[dict(byteLength=len(self.binary),uri='data:application/octet-stream;base64,'+base64.b64encode(self.binary).decode())]
        (ROOT/(name+'.gltf.json')).write_text(json.dumps(self.g,separators=(',',':'))+'\n')
def quat(axis,angle):
    v=[0.,0.,0.,math.cos(angle/2)];v[axis]=math.sin(angle/2);return v
def prism(k,name,rings,sides,color,**kw): return k.node(name,k.shape(rings,sides,color),**kw)
def bar(k,name,color,p,s,parent=None,r=None):return prism(k,name,[(-.5,.7071068),(.5,.7071068)],4,color,p=p,s=s,r=r,parent=parent)
def relay():
    k=Kit()
    prism(k,'Cast foot',[(0,.46),(.09,.5),(.17,.43),(.23,.27)],8,'405864')
    prism(k,'Housing',[(.2,.27),(.40,.41),(.68,.41),(.75,.25)],8,'d58e49')
    prism(k,'Band',[(.47,.412),(.53,.412)],8,'253f4c')
    prism(k,'Lens',[(.74,.19),(1.02,.18),(1.08,.12)],8,'78d8c6')
    pivot=k.node('Sweep',p=[0,.84,0])
    bar(k,'Reflector','f6c67a',[.26,0,0],[.12,.29,.26],pivot)
    prism(k,'Cap',[(1.06,.22),(1.17,.07)],8,'6e7774')
    k.anim('Sweep',pivot,1,[0,math.pi/2,math.pi,3*math.pi/2,2*math.pi],2.2)
    k.anim('Scan',pivot,1,[-1.2,0,1.2,0,-1.2],2.4);k.save('relay')
def rotor():
    k=Kit()
    prism(k,'Plinth',[(0,.42),(.16,.42),(.21,.32)],6,'526470')
    prism(k,'Column',[(.2,.17),(1.48,.10)],8,'e8c18c')
    rotor=k.node('Rotor',p=[0,1.47,.13])
    prism(k,'Hub',[(-.10,.14),(.05,.18),(.14,.08)],8,'e5994f',r=quat(0,math.pi/2),parent=rotor)
    for i in range(3):
        spoke=k.node('Blade pivot '+str(i),r=quat(2,i*2*math.pi/3),parent=rotor)
        bar(k,'Blade','68aca4',[.04,.34,0],[.14,.55,.09],spoke,quat(2,-.18))
        bar(k,'Tip','edbf79',[.09,.61,0],[.18,.13,.1],spoke,quat(2,-.18))
    k.anim('Breeze',rotor,2,[0,math.pi/2,math.pi,3*math.pi/2,2*math.pi],3.2);k.save('rotor')
def pine():
    k=Kit();prism(k,'Trunk',[(0,.19),(.17,.115),(1.9,.05)],7,'92775e');top=k.node('Canopy pivot',p=[0,.46,0])
    for n,(y,r,h,c) in enumerate([(0,.64,.94,'39645e'),(.48,.53,.9,'538374'),(.98,.34,.8,'88ac83')]):
        prism(k,'Needles '+str(n),[(0,r),(.12,r*.92),(h,0)],7,c,p=[0,y,0],parent=top)
    k.anim('Sway',top,2,[0,.065,0,-.045,0],3.6);k.save('pine')
def case():
    k=Kit();bar(k,'Shell','48676d',[0,.36,0],[.98,.65,.76])
    for x in [-.35,.35]:
        bar(k,'Strap','d6ac6a',[x,.36,0],[.10,.69,.79])
        bar(k,'Latch','394d55',[x,.42,.41],[.12,.16,.04])
    for x in [-.15,.15]:bar(k,'Grip mount','273944',[x,.75,0],[.05,.14,.08])
    bar(k,'Grip','a0b7ad',[0,.82,0],[.34,.054,.072]);k.save('case')
if __name__=='__main__':relay();rotor();pine();case()
