"""Generate the Willow Crossing kit as self-contained glTF 2.0, using only Python stdlib.
Original meshes/materials, MIT. Coordinates Y-up, entrance on +Z, all models grounded at Y=0.
Geometry is joined by material to bound the draw calls even in a grove of many trees.
"""
from pathlib import Path
import math, struct, random, json,base64
from collections import defaultdict
DIR=Path(__file__).resolve().parents[1]/'assets/world-pack'
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def unit(a):
    d=math.sqrt(dot(a,a)) or 1
    return tuple(x/d for x in a)
class Mesh:
    def __init__(self):self.geo=defaultdict(list)
    def face(self,points,color,out):
        for i in range(1,len(points)-1):
            a,b,c=points[0],points[i],points[i+1];n=cross(sub(b,a),sub(c,a))
            if dot(n,n)<1e-12:continue
            if dot(n,out)<0:b,c=c,b;n=tuple(-x for x in n)
            self.geo[color].append(((a,b,c),unit(n)))
    def rings(self,rings,colors,caps=True): # convex horizontal or axial cross sections
        coords=sum(rings,[]); mid=tuple(sum(x[i] for x in coords)/len(coords) for i in range(3));n=len(rings[0])
        def face(poly,clr):self.face(poly,clr,sub(tuple(sum(p[i] for p in poly)/len(poly) for i in range(3)),mid))
        for j,(r,q) in enumerate(zip(rings,rings[1:])):
            for i in range(n):
                ni=(i+1)%n; face([r[i],r[ni],q[ni],q[i]],colors[j] if isinstance(colors,list) else colors)
        if caps:face(rings[0],colors[0] if isinstance(colors,list) else colors);face(rings[-1],colors[-1] if isinstance(colors,list) else colors)
    def box(self,x,y,z,w,h,d,c,angle=0):
        ax,ay=math.cos(angle),math.sin(angle)
        def p(a,b,f):return(x+a*ax-b*ay,y+a*ay+b*ax,z+f)
        self.rings([[p(a,b,f) for a,b in [(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)]] for f in [-d/2,d/2]],c)
    def stem(self,a,b,r1,r2,c,sides=7):
        axis=unit(sub(b,a));u=unit(cross(axis,(0,0,1) if abs(axis[2])<.9 else (1,0,0)));v=cross(axis,u)
        self.rings([[tuple(center[k]+radius*(math.cos(i*2*math.pi/sides)*u[k]+math.sin(i*2*math.pi/sides)*v[k]) for k in range(3)) for i in range(sides)] for center,radius in [(a,r1),(b,r2)]],c)
    def dome(self,center,size,color,seed):
        rng=random.Random(seed);n=7;rings=[]
        for j,(radius,height) in enumerate([(.38,-.9),(.93,-.42),(1,.20),(.65,.72),(.18,1.)]):
            arr=[]
            for i in range(n):
                a=(i+.25*j)*2*math.pi/n; rr=radius*rng.uniform(.85,1.08)
                arr.append(tuple(center[k]+size[k]*v for k,v in enumerate([rr*math.cos(a),height+rng.uniform(-.06,.06),rr*math.sin(a)])))
            rings.append(arr)
        self.rings(rings,color)
    def save(self,name):
        g=dict(asset={'version':'2.0','generator':'Tersivo Willow Crossing / original procedural meshes','copyright':'Tersivo contributors, MIT'},scene=0,scenes=[{'nodes':[0]}],nodes=[{'name':name,'mesh':0}],meshes=[{'name':name,'primitives':[]}],materials=[],accessors=[],bufferViews=[])
        binary=bytearray()
        def attr(values,kind,with_bounds=False):
            off=len(binary)
            for p in values:binary.extend(struct.pack('<fff',*p))
            idx=len(g['bufferViews']);g['bufferViews'].append(dict(buffer=0,byteOffset=off,byteLength=len(binary)-off,target=34962))
            a=dict(bufferView=idx,componentType=5126,count=len(values),type=kind)
            if with_bounds:a.update(min=list(map(min,zip(*values))),max=list(map(max,zip(*values))))
            g['accessors'].append(a);return len(g['accessors'])-1
        for color,tris in self.geo.items():
            rgb=[int(color[i:i+2],16)/255 for i in (0,2,4)];rgb=[c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in rgb]
            mi=len(g['materials']);g['materials'].append(dict(name='#'+color,pbrMetallicRoughness=dict(baseColorFactor=[*rgb,1],roughnessFactor=.88,metallicFactor=0)))
            p=attr([v for vs,_ in tris for v in vs],'VEC3',True);n=attr([n for _,n in tris for _ in range(3)],'VEC3')
            g['meshes'][0]['primitives'].append(dict(attributes=dict(POSITION=p,NORMAL=n),material=mi))
        g['buffers']=[dict(byteLength=len(binary),uri='data:application/octet-stream;base64,'+base64.b64encode(binary).decode())]
        (DIR/(name+'.gltf.json')).write_text(json.dumps(g,separators=(',',':'))+'\n')
def house(lodge):
    k=Mesh(); w,h,d=(2.18,1.9,1.9) if lodge else (2.4,1.30,1.6); pitch=.71 if lodge else .66
    wall,timber,roof,roof2,roof3=('d8b27f','614d43','455f64','506e73','3e5359') if lodge else ('ebce9d','795541','af5842','c26c50','914939')
    k.box(0,.09,0,w+.12,.18,d+.12,'827d70')
    k.rings([[(x,y,z) for x,y in [(-w/2,.16),(w/2,.16),(w/2,h),(0,h+w/2*pitch),(-w/2,h)]] for z in [-d/2,d/2]],wall)
    # Pitched roof planes with separate overhanging ridges and rows of hand-laid tiles.
    front=d/2;rz=d+.48
    for side in [-1,1]:
        a=side*math.atan(-pitch);over=w/2+.24
        length=over*math.sqrt(1+pitch**2); y=h+w/2*pitch
        k.box(side*over/2,y-pitch*over/2+.026,0,length+.035,.105,rz,roof,a)
        for i in range(3):
            along=(i+.75)/3*over
            k.box(side*along,y-pitch*along+.098,0,length/3*.87,.036,rz+.015,[roof2,roof,roof3][i],a)
    k.stem((0,h+w/2*pitch+.1,-rz/2-.025),(0,h+w/2*pitch+.1,rz/2+.025),.09,.09,roof2,8)
    for x in [-w/2+.06,w/2-.06]:
        for z in [-front-.018,front+.018]:k.box(x,(h+.16)/2,z,.085,h-.16,.07,timber)
    k.box(0,.30,front+.021,w,.12,.064,timber);k.box(0,h-.065,front+.022,w,.11,.07,timber)
    # Door recessed into a lintelled frame; split window panes, stone stoop, shutters.
    dx=-w*.14
    k.box(dx,.60,front+.048,.54,.91,.095,timber)
    k.box(dx,.59,front+.103,.43,.77,.035,'457871' if not lodge else '80583f')
    k.box(dx-.11,.65,front+.132,.028,.045,.02,'f1cc82')
    k.box(dx,.075,front+.22,.78,.15,.45,'ada58e')
    def window(x,y,side=False):
        for width,height,depth,clr,off in [(.57,.53,.06,timber,0),(.44,.40,.04,'79a8a4',.042),(.038,.42,.055,'eed4a1',.067),(.46,.036,.055,'eed4a1',.068),(.64,.056,.12,'b48256',.052)]:
            yy=y-(.264 if width==.64 else 0)
            if not side:k.box(x,yy,front+.045+off,width,height,depth,clr)
            else:k.box(w/2+.038+off,yy,x,depth,height,width,clr)
    window(w*.278,.84);window(.18,.84,True)
    if lodge:
        window(-w*.26,1.52);window(w*.26,1.52);k.box(0,1.17,front+.065,w,.08,.08,timber)
        for side in [-1,1]:k.box(side*.46,1.52,-front-.042,.078,.90,.075,timber,side*.77)
    else:
        for x in [w*.278-.37,w*.278+.37]:k.box(x,.83,front+.07,.11,.51,.055,'558379')
        k.box(0,h+.25,front+.032,.13,.57,.07,timber)
    x,z=-w*.29,-d*.28;cy=h+w/2*pitch-.1
    k.box(x,cy,z,.33,.79,.34,'8d7666');k.box(x,cy+.38,z,.41,.13,.41,'a58a77')
    k.save('lodge' if lodge else 'cottage')
def tree(birch):
    k=Mesh();bark='d7cdb5' if birch else '786047'
    k.stem((0,0,0),(.06,1.37,.02),.12 if birch else .20,.07 if birch else .13,bark)
    for i,(a,b) in enumerate([((.035,.76,0),(-.37,1.54,.06)),((.05,.94,.02),(.48,1.58,-.12)),((.04,1.02,0),(.02,1.72,.44))]):
        k.stem(a,b,.055 if birch else .103,.029,bark,6)
    if birch:
        for i in range(4):k.stem((.014*i,.19+i*.25,.005*i),(.015*i,.22+i*.25,.005*i),.125-i*.012,.113-i*.012,'78756b')
    pal=['73865a','91a95d','a6b764','bdc87d'] if birch else ['487761','68905b','81a561','9eb674']
    top=1.13 if birch else .93;width=.62 if birch else .85
    for i,(x,y,z,scale) in enumerate([(-.38,1.55,0,.68),(.42,1.70,-.16,.71),(.10,1.78,.41,.63),(-.1,2.1,-.12,.73)]):
        k.dome((x*.8,y,z),(width*scale,top*scale,width*scale),pal[i],207+i)
    k.save('birch' if birch else 'oak')
def meadow():
    k=Mesh();n=14;rz=random.Random(384)
    angle=[i/n*2*math.pi for i in range(n)]
    base=[(math.cos(a)*5.1*rz.uniform(.97,1.03),math.sin(a)*4.3*rz.uniform(.96,1.04)) for a in angle]
    k.rings([[(x*r,y,z*r) for x,z in base] for y,r in [(-.48,.88),(-.30,1),(-.085,1.008),(.025,.995)]],['8b7763','aa9171','829657'])
    # Little blades and pale meadow flowers, not camera-facing billboards.
    for i in range(22):
        a=rz.random()*math.tau;r=math.sqrt(rz.random())*.95;x=4.8*r*math.cos(a);z=3.9*r*math.sin(a)
        for j in range(3):
            v=rz.uniform(.08,.2);dx=rz.uniform(-.09,.09);dz=rz.uniform(-.09,.09)
            k.stem((x+dx,.015,z+dz),(x+dx*1.35,.025+v,z+dz*1.5),.03,.004,'9eaf70',3)
        if i%4==0:k.dome((x,.16,z),(.065,.05,.058),'ebd484',100+i)
    k.save('meadow')
def props():
    k=Mesh()
    for x in [-.82,.82]:
        k.stem((x,0,0),(x,.83,0),.087,.077,'8e6e52',5)
        k.stem((x,.83,0),(x,.92,0),.079,.012,'b89367',5)
    for y in [.31,.62]:k.box(0,y,-.015,1.82,.12,.085,'b99569')
    k.save('fence')
    k=Mesh()
    for i,(x,z,size,clr) in enumerate([(-.17,.02,.51,'868b84'),(.24,-.05,.37,'a0a698'),(.2,.21,.23,'737e77')]):
        k.dome((x,size*.30,z),(size,size*.65,size*.8),clr,818+i)
    k.save('rock')
if __name__=='__main__':
    DIR.mkdir(exist_ok=True);house(False);house(True);tree(False);tree(True);meadow();props()
