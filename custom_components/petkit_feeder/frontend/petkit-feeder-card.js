var G=globalThis,X=G.ShadowRoot&&(G.ShadyCSS===void 0||G.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,le=Symbol(),Me=new WeakMap;class q{constructor(e,t,i){if(this._$cssResult$=!0,i!==le)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=e,this.t=t}get styleSheet(){let e=this.o,t=this.t;if(X&&e===void 0){let i=t!==void 0&&t.length===1;i&&(e=Me.get(t)),e===void 0&&((this.o=e=new CSSStyleSheet).replaceSync(this.cssText),i&&Me.set(t,e))}return e}toString(){return this.cssText}}var Ce=(e)=>new q(typeof e=="string"?e:e+"",void 0,le),f=(e,...t)=>{let i=e.length===1?e[0]:t.reduce((s,n,r)=>s+((a)=>{if(a._$cssResult$===!0)return a.cssText;if(typeof a=="number")return a;throw Error("Value passed to 'css' function must be a 'css' function result: "+a+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(n)+e[r+1],e[0]);return new q(i,e,le)},Re=(e,t)=>{if(X)e.adoptedStyleSheets=t.map((i)=>i instanceof CSSStyleSheet?i:i.styleSheet);else for(let i of t){let s=document.createElement("style"),n=G.litNonce;n!==void 0&&s.setAttribute("nonce",n),s.textContent=i.cssText,e.appendChild(s)}},de=X?(e)=>e:(e)=>e instanceof CSSStyleSheet?((t)=>{let i="";for(let s of t.cssRules)i+=s.cssText;return Ce(i)})(e):e;var{is:Rt,defineProperty:Pt,getOwnPropertyDescriptor:Ft,getOwnPropertyNames:Dt,getOwnPropertySymbols:Ut,getPrototypeOf:zt}=Object,Y=globalThis,Pe=Y.trustedTypes,Ot=Pe?Pe.emptyScript:"",Lt=Y.reactiveElementPolyfillSupport,I=(e,t)=>e,ce={toAttribute(e,t){switch(t){case Boolean:e=e?Ot:null;break;case Object:case Array:e=e==null?e:JSON.stringify(e)}return e},fromAttribute(e,t){let i=e;switch(t){case Boolean:i=e!==null;break;case Number:i=e===null?null:Number(e);break;case Object:case Array:try{i=JSON.parse(e)}catch(s){i=null}}return i}},De=(e,t)=>!Rt(e,t),Fe={attribute:!0,type:String,converter:ce,reflect:!1,useDefault:!1,hasChanged:De};Symbol.metadata??=Symbol("metadata"),Y.litPropertyMetadata??=new WeakMap;class T extends HTMLElement{static addInitializer(e){this._$Ei(),(this.l??=[]).push(e)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(e,t=Fe){if(t.state&&(t.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(e)&&((t=Object.create(t)).wrapped=!0),this.elementProperties.set(e,t),!t.noAccessor){let i=Symbol(),s=this.getPropertyDescriptor(e,i,t);s!==void 0&&Pt(this.prototype,e,s)}}static getPropertyDescriptor(e,t,i){let{get:s,set:n}=Ft(this.prototype,e)??{get(){return this[t]},set(r){this[t]=r}};return{get:s,set(r){let a=s?.call(this);n?.call(this,r),this.requestUpdate(e,a,i)},configurable:!0,enumerable:!0}}static getPropertyOptions(e){return this.elementProperties.get(e)??Fe}static _$Ei(){if(this.hasOwnProperty(I("elementProperties")))return;let e=zt(this);e.finalize(),e.l!==void 0&&(this.l=[...e.l]),this.elementProperties=new Map(e.elementProperties)}static finalize(){if(this.hasOwnProperty(I("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(I("properties"))){let t=this.properties,i=[...Dt(t),...Ut(t)];for(let s of i)this.createProperty(s,t[s])}let e=this[Symbol.metadata];if(e!==null){let t=litPropertyMetadata.get(e);if(t!==void 0)for(let[i,s]of t)this.elementProperties.set(i,s)}this._$Eh=new Map;for(let[t,i]of this.elementProperties){let s=this._$Eu(t,i);s!==void 0&&this._$Eh.set(s,t)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(e){let t=[];if(Array.isArray(e)){let i=new Set(e.flat(1/0).reverse());for(let s of i)t.unshift(de(s))}else e!==void 0&&t.push(de(e));return t}static _$Eu(e,t){let i=t.attribute;return i===!1?void 0:typeof i=="string"?i:typeof e=="string"?e.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise((e)=>this.enableUpdating=e),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach((e)=>e(this))}addController(e){(this._$EO??=new Set).add(e),this.renderRoot!==void 0&&this.isConnected&&e.hostConnected?.()}removeController(e){this._$EO?.delete(e)}_$E_(){let e=new Map,t=this.constructor.elementProperties;for(let i of t.keys())this.hasOwnProperty(i)&&(e.set(i,this[i]),delete this[i]);e.size>0&&(this._$Ep=e)}createRenderRoot(){let e=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return Re(e,this.constructor.elementStyles),e}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach((e)=>e.hostConnected?.())}enableUpdating(e){}disconnectedCallback(){this._$EO?.forEach((e)=>e.hostDisconnected?.())}attributeChangedCallback(e,t,i){this._$AK(e,i)}_$ET(e,t){let i=this.constructor.elementProperties.get(e),s=this.constructor._$Eu(e,i);if(s!==void 0&&i.reflect===!0){let n=(i.converter?.toAttribute!==void 0?i.converter:ce).toAttribute(t,i.type);this._$Em=e,n==null?this.removeAttribute(s):this.setAttribute(s,n),this._$Em=null}}_$AK(e,t){let i=this.constructor,s=i._$Eh.get(e);if(s!==void 0&&this._$Em!==s){let n=i.getPropertyOptions(s),r=typeof n.converter=="function"?{fromAttribute:n.converter}:n.converter?.fromAttribute!==void 0?n.converter:ce;this._$Em=s;let a=r.fromAttribute(t,n.type);this[s]=a??this._$Ej?.get(s)??a,this._$Em=null}}requestUpdate(e,t,i,s=!1,n){if(e!==void 0){let r=this.constructor;if(s===!1&&(n=this[e]),i??=r.getPropertyOptions(e),!((i.hasChanged??De)(n,t)||i.useDefault&&i.reflect&&n===this._$Ej?.get(e)&&!this.hasAttribute(r._$Eu(e,i))))return;this.C(e,t,i)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(e,t,{useDefault:i,reflect:s,wrapped:n},r){i&&!(this._$Ej??=new Map).has(e)&&(this._$Ej.set(e,r??t??this[e]),n!==!0||r!==void 0)||(this._$AL.has(e)||(this.hasUpdated||i||(t=void 0),this._$AL.set(e,t)),s===!0&&this._$Em!==e&&(this._$Eq??=new Set).add(e))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(t){Promise.reject(t)}let e=this.scheduleUpdate();return e!=null&&await e,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(let[s,n]of this._$Ep)this[s]=n;this._$Ep=void 0}let i=this.constructor.elementProperties;if(i.size>0)for(let[s,n]of i){let{wrapped:r}=n,a=this[s];r!==!0||this._$AL.has(s)||a===void 0||this.C(s,void 0,n,a)}}let e=!1,t=this._$AL;try{e=this.shouldUpdate(t),e?(this.willUpdate(t),this._$EO?.forEach((i)=>i.hostUpdate?.()),this.update(t)):this._$EM()}catch(i){throw e=!1,this._$EM(),i}e&&this._$AE(t)}willUpdate(e){}_$AE(e){this._$EO?.forEach((t)=>t.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(e)),this.updated(e)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(e){return!0}update(e){this._$Eq&&=this._$Eq.forEach((t)=>this._$ET(t,this[t])),this._$EM()}updated(e){}firstUpdated(e){}}T.elementStyles=[],T.shadowRootOptions={mode:"open"},T[I("elementProperties")]=new Map,T[I("finalized")]=new Map,Lt?.({ReactiveElement:T}),(Y.reactiveElementVersions??=[]).push("2.1.2");var pe=globalThis,Ue=(e)=>e,Z=pe.trustedTypes,ze=Z?Z.createPolicy("lit-html",{createHTML:(e)=>e}):void 0;var k=`lit$${Math.random().toFixed(9).slice(2)}$`,he="?"+k,Nt=`<${he}>`,P=document,B=()=>P.createComment(""),j=(e)=>e===null||typeof e!="object"&&typeof e!="function",ue=Array.isArray,Ve=(e)=>ue(e)||typeof e?.[Symbol.iterator]=="function";var V=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,Oe=/-->/g,Le=/>/g,C=RegExp(`>|[ 	
\f\r](?:([^\\s"'>=/]+)([ 	
\f\r]*=[ 	
\f\r]*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),Ne=/'/g,He=/"/g,Be=/^(?:script|style|textarea|title)$/i,me=(e)=>(t,...i)=>({_$litType$:e,strings:t,values:i}),o=me(1),hi=me(2),ui=me(3),S=Symbol.for("lit-noChange"),c=Symbol.for("lit-nothing"),Ie=new WeakMap,R=P.createTreeWalker(P,129);function je(e,t){if(!ue(e)||!e.hasOwnProperty("raw"))throw Error("invalid template strings array");return ze!==void 0?ze.createHTML(t):t}var Ke=(e,t)=>{let i=e.length-1,s=[],n,r=t===2?"<svg>":t===3?"<math>":"",a=V;for(let d=0;d<i;d++){let l=e[d],g,p,h=-1,m=0;for(;m<l.length&&(a.lastIndex=m,p=a.exec(l),p!==null);)m=a.lastIndex,a===V?p[1]==="!--"?a=Oe:p[1]!==void 0?a=Le:p[2]!==void 0?(Be.test(p[2])&&(n=RegExp("</"+p[2],"g")),a=C):p[3]!==void 0&&(a=C):a===C?p[0]===">"?(a=n??V,h=-1):p[1]===void 0?h=-2:(h=a.lastIndex-p[2].length,g=p[1],a=p[3]===void 0?C:p[3]==='"'?He:Ne):a===He||a===Ne?a=C:a===Oe||a===Le?a=V:(a=C,n=void 0);let u=a===C&&e[d+1].startsWith("/>")?" ":"";r+=a===V?l+Nt:h>=0?(s.push(g),l.slice(0,h)+"$lit$"+l.slice(h)+k+u):l+k+(h===-2?d:u)}return[je(e,r+(e[i]||"<?>")+(t===2?"</svg>":t===3?"</math>":"")),s]};class K{constructor({strings:e,_$litType$:t},i){let s;this.parts=[];let n=0,r=0,a=e.length-1,d=this.parts,[l,g]=Ke(e,t);if(this.el=K.createElement(l,i),R.currentNode=this.el.content,t===2||t===3){let p=this.el.content.firstChild;p.replaceWith(...p.childNodes)}for(;(s=R.nextNode())!==null&&d.length<a;){if(s.nodeType===1){if(s.hasAttributes())for(let p of s.getAttributeNames())if(p.endsWith("$lit$")){let h=g[r++],m=s.getAttribute(p).split(k),u=/([.?@])?(.*)/.exec(h);d.push({type:1,index:n,name:u[2],strings:m,ctor:u[1]==="."?ge:u[1]==="?"?_e:u[1]==="@"?ve:O}),s.removeAttribute(p)}else p.startsWith(k)&&(d.push({type:6,index:n}),s.removeAttribute(p));if(Be.test(s.tagName)){let p=s.textContent.split(k),h=p.length-1;if(h>0){s.textContent=Z?Z.emptyScript:"";for(let m=0;m<h;m++)s.append(p[m],B()),R.nextNode(),d.push({type:2,index:++n});s.append(p[h],B())}}}else if(s.nodeType===8)if(s.data===he)d.push({type:2,index:n});else{let p=-1;for(;(p=s.data.indexOf(k,p+1))!==-1;)d.push({type:7,index:n}),p+=k.length-1}n++}}static createElement(e,t){let i=P.createElement("template");return i.innerHTML=e,i}}function F(e,t,i=e,s){if(t===S)return t;let n=s!==void 0?i._$Co?.[s]:i._$Cl,r=j(t)?void 0:t._$litDirective$;return n?.constructor!==r&&(n?._$AO?.(!1),r===void 0?n=void 0:(n=new r(e),n._$AT(e,i,s)),s!==void 0?(i._$Co??=[])[s]=n:i._$Cl=n),n!==void 0&&(t=F(e,n._$AS(e,t.values),n,s)),t}class fe{constructor(e,t){this._$AV=[],this._$AN=void 0,this._$AD=e,this._$AM=t}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(e){let{el:{content:t},parts:i}=this._$AD,s=(e?.creationScope??P).importNode(t,!0);R.currentNode=s;let n=R.nextNode(),r=0,a=0,d=i[0];for(;d!==void 0;){if(r===d.index){let l;d.type===2?l=new z(n,n.nextSibling,this,e):d.type===1?l=new d.ctor(n,d.name,d.strings,this,e):d.type===6&&(l=new xe(n,this,e)),this._$AV.push(l),d=i[++a]}r!==d?.index&&(n=R.nextNode(),r++)}return R.currentNode=P,s}p(e){let t=0;for(let i of this._$AV)i!==void 0&&(i.strings!==void 0?(i._$AI(e,i,t),t+=i.strings.length-2):i._$AI(e[t])),t++}}class z{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(e,t,i,s){this.type=2,this._$AH=c,this._$AN=void 0,this._$AA=e,this._$AB=t,this._$AM=i,this.options=s,this._$Cv=s?.isConnected??!0}get parentNode(){let e=this._$AA.parentNode,t=this._$AM;return t!==void 0&&e?.nodeType===11&&(e=t.parentNode),e}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(e,t=this){e=F(this,e,t),j(e)?e===c||e==null||e===""?(this._$AH!==c&&this._$AR(),this._$AH=c):e!==this._$AH&&e!==S&&this._(e):e._$litType$!==void 0?this.$(e):e.nodeType!==void 0?this.T(e):Ve(e)?this.k(e):this._(e)}O(e){return this._$AA.parentNode.insertBefore(e,this._$AB)}T(e){this._$AH!==e&&(this._$AR(),this._$AH=this.O(e))}_(e){this._$AH!==c&&j(this._$AH)?this._$AA.nextSibling.data=e:this.T(P.createTextNode(e)),this._$AH=e}$(e){let{values:t,_$litType$:i}=e,s=typeof i=="number"?this._$AC(e):(i.el===void 0&&(i.el=K.createElement(je(i.h,i.h[0]),this.options)),i);if(this._$AH?._$AD===s)this._$AH.p(t);else{let n=new fe(s,this),r=n.u(this.options);n.p(t),this.T(r),this._$AH=n}}_$AC(e){let t=Ie.get(e.strings);return t===void 0&&Ie.set(e.strings,t=new K(e)),t}k(e){ue(this._$AH)||(this._$AH=[],this._$AR());let t=this._$AH,i,s=0;for(let n of e)s===t.length?t.push(i=new z(this.O(B()),this.O(B()),this,this.options)):i=t[s],i._$AI(n),s++;s<t.length&&(this._$AR(i&&i._$AB.nextSibling,s),t.length=s)}_$AR(e=this._$AA.nextSibling,t){for(this._$AP?.(!1,!0,t);e!==this._$AB;){let i=Ue(e).nextSibling;Ue(e).remove(),e=i}}setConnected(e){this._$AM===void 0&&(this._$Cv=e,this._$AP?.(e))}}class O{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(e,t,i,s,n){this.type=1,this._$AH=c,this._$AN=void 0,this.element=e,this.name=t,this._$AM=s,this.options=n,i.length>2||i[0]!==""||i[1]!==""?(this._$AH=Array(i.length-1).fill(new String),this.strings=i):this._$AH=c}_$AI(e,t=this,i,s){let n=this.strings,r=!1;if(n===void 0)e=F(this,e,t,0),r=!j(e)||e!==this._$AH&&e!==S,r&&(this._$AH=e);else{let a=e,d,l;for(e=n[0],d=0;d<n.length-1;d++)l=F(this,a[i+d],t,d),l===S&&(l=this._$AH[d]),r||=!j(l)||l!==this._$AH[d],l===c?e=c:e!==c&&(e+=(l??"")+n[d+1]),this._$AH[d]=l}r&&!s&&this.j(e)}j(e){e===c?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,e??"")}}class ge extends O{constructor(){super(...arguments),this.type=3}j(e){this.element[this.name]=e===c?void 0:e}}class _e extends O{constructor(){super(...arguments),this.type=4}j(e){this.element.toggleAttribute(this.name,!!e&&e!==c)}}class ve extends O{constructor(e,t,i,s,n){super(e,t,i,s,n),this.type=5}_$AI(e,t=this){if((e=F(this,e,t,0)??c)===S)return;let i=this._$AH,s=e===c&&i!==c||e.capture!==i.capture||e.once!==i.once||e.passive!==i.passive,n=e!==c&&(i===c||s);s&&this.element.removeEventListener(this.name,this,i),n&&this.element.addEventListener(this.name,this,e),this._$AH=e}handleEvent(e){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,e):this._$AH.handleEvent(e)}}class xe{constructor(e,t,i){this.element=e,this.type=6,this._$AN=void 0,this._$AM=t,this.options=i}get _$AU(){return this._$AM._$AU}_$AI(e){F(this,e)}}var We={M:"$lit$",P:k,A:he,C:1,L:Ke,R:fe,D:Ve,V:F,I:z,H:O,N:_e,U:ve,B:ge,F:xe},Ht=pe.litHtmlPolyfillSupport;Ht?.(K,z),(pe.litHtmlVersions??=[]).push("3.3.3");var Ge=(e,t,i)=>{let s=i?.renderBefore??t,n=s._$litPart$;if(n===void 0){let r=i?.renderBefore??null;s._$litPart$=n=new z(t.insertBefore(B(),r),r,void 0,i??{})}return n._$AI(e),n};var be=globalThis;class _ extends T{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){let e=super.createRenderRoot();return this.renderOptions.renderBefore??=e.firstChild,e}update(e){let t=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(e),this._$Do=Ge(t,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return S}}_._$litElement$=!0,_.finalized=!0,be.litElementHydrateSupport?.({LitElement:_});var It=be.litElementPolyfillSupport;It?.({LitElement:_});(be.litElementVersions??=[]).push("4.2.2");var Xe={ATTRIBUTE:1,CHILD:2,PROPERTY:3,BOOLEAN_ATTRIBUTE:4,EVENT:5,ELEMENT:6},qe=(e)=>(...t)=>({_$litDirective$:e,values:t});class ye{constructor(e){}get _$AU(){return this._$AM._$AU}_$AT(e,t,i){this._$Ct=e,this._$AM=t,this._$Ci=i}_$AS(e,t){return this.update(e,t)}update(e,t){return this.render(...t)}}var{I:Vt}=We,Ye=(e)=>e;var Ze=()=>document.createComment(""),L=(e,t,i)=>{let s=e._$AA.parentNode,n=t===void 0?e._$AB:t._$AA;if(i===void 0){let r=s.insertBefore(Ze(),n),a=s.insertBefore(Ze(),n);i=new Vt(r,a,e,e.options)}else{let r=i._$AB.nextSibling,a=i._$AM,d=a!==e;if(d){let l;i._$AQ?.(e),i._$AM=e,i._$AP!==void 0&&(l=e._$AU)!==a._$AU&&i._$AP(l)}if(r!==n||d){let l=i._$AA;for(;l!==r;){let g=Ye(l).nextSibling;Ye(s).insertBefore(l,n),l=g}}}return i},A=(e,t,i=e)=>(e._$AI(t,i),e),Bt={},Je=(e,t=Bt)=>e._$AH=t,Qe=(e)=>e._$AH,J=(e)=>{e._$AR(),e._$AA.remove()};var et=(e,t,i)=>{let s=new Map;for(let n=t;n<=i;n++)s.set(e[n],n);return s},N=qe(class extends ye{constructor(e){if(super(e),e.type!==Xe.CHILD)throw Error("repeat() can only be used in text expressions")}dt(e,t,i){let s;i===void 0?i=t:t!==void 0&&(s=t);let n=[],r=[],a=0;for(let d of e)n[a]=s?s(d,a):a,r[a]=i(d,a),a++;return{values:r,keys:n}}render(e,t,i){return this.dt(e,t,i).values}update(e,[t,i,s]){let n=Qe(e),{values:r,keys:a}=this.dt(t,i,s);if(!Array.isArray(n))return this.ut=a,r;let d=this.ut??=[],l=[],g,p,h=0,m=n.length-1,u=0,x=r.length-1;for(;h<=m&&u<=x;)if(n[h]===null)h++;else if(n[m]===null)m--;else if(d[h]===a[u])l[u]=A(n[h],r[u]),h++,u++;else if(d[m]===a[x])l[x]=A(n[m],r[x]),m--,x--;else if(d[h]===a[x])l[x]=A(n[h],r[x]),L(e,l[x+1],n[h]),h++,x--;else if(d[m]===a[u])l[u]=A(n[m],r[u]),L(e,n[h],n[m]),m--,u++;else if(g===void 0&&(g=et(a,u,x),p=et(d,h,m)),g.has(d[h]))if(g.has(d[m])){let w=p.get(a[u]),ae=w!==void 0?n[w]:null;if(ae===null){let Ee=L(e,n[h]);A(Ee,r[u]),l[u]=Ee}else l[u]=A(ae,r[u]),L(e,n[h],ae),n[w]=null;u++}else J(n[m]),m--;else J(n[h]),h++;for(;u<=x;){let w=L(e,l[x+1]);A(w,r[u]),l[u++]=w}for(;h<=m;){let w=n[h++];w!==null&&J(w)}return this.ut=a,Je(e,l),S}});var jt={food_low:{title:"Food low",icon:"mdi:alert-outline",tone:"warn"},feeder_offline:{title:"Feeder offline",icon:"mdi:wifi-off",tone:"bad"},feed_failed:{title:"Feed failed",icon:"mdi:alert-circle-outline",tone:"bad"},meal_missed:{title:"Meal missed",icon:"mdi:clock-alert-outline",tone:"bad"}};function tt(e,t,i,s){if(!e.length)return c;let n=e.filter((r)=>r.dismissible).length;return o`<section class="alerts" role="alert">
    ${N(e,(r)=>r.id,(r)=>{let a=jt[r.kind];return o`<div class="alert tone-${a.tone}" data-kind=${r.kind}>
          <span class="alert-icon"><ha-icon icon=${a.icon}></ha-icon></span>
          <div class="alert-text">
            <div class="alert-title">${a.title}<span class="alert-at num">${t.when(r.at,i)}</span></div>
            <div class="alert-msg">${r.message}</div>
          </div>
          ${r.dismissible?o`<button class="pill small" ?disabled=${s.busy(r)} @click=${()=>s.dismiss(r)}>Dismiss</button>`:c}
        </div>`})}
    ${n>1?o`<div class="alert-all">
          <button class="pill small" ?disabled=${s.busy(null)} @click=${s.dismissAll}>Dismiss all</button>
        </div>`:c}
  </section>`}var it=f`
  .alerts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
    gap: 8px;
  }
  .alert {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 12px;
    border-radius: var(--pf-radius-inner);
    border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
    background: color-mix(in srgb, var(--tone) 12%, var(--pf-bg));
  }
  .alert-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--tone);
    color: #fff;
    --mdc-icon-size: 20px;
  }
  .alert-text {
    flex: 1;
    min-width: 0;
  }
  .alert-title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: 15px;
    font-weight: 600;
  }
  .alert-at {
    font-size: 13px;
    font-weight: 500;
    color: var(--pf-text-2);
  }
  .alert-msg {
    margin-top: 1px;
    font-size: 14px;
    color: var(--pf-text-2);
  }
  .alert-all {
    grid-column: 1 / -1;
    display: flex;
    justify-content: flex-end;
  }
`;function b(e,t){let i=window.customElements;i.define(e,t),i.whenDefined("home-assistant").then(()=>{let s=window.customElements;if(s!==i&&!s.get(e))s.define(e,t)})}var nt=0.5,rt=100;function W(e,t){return t==="oz"?e/28.349523125:e}function Kt(e,t){return t==="oz"?e*28.349523125:e}function st(e){return e==="oz"?0.1:1}function $e(e){return e==="oz"?1:0}function Q(e,t){let i=10**$e(t);return Math.round(e*i)/i}function ee(e,t,i){let s=Q(W(0.5,i),i),n=Q(W(100,i),i),r=Q(Q(W(e,i),i)+t*st(i),i),a=Math.min(Math.max(r,Math.max(s,st(i))),n);return Math.min(Math.max(Kt(a,i),0.5),100)}var Wt=86400;function Gt(e){switch(e?.number_format){case"comma_decimal":return"en-US";case"decimal_comma":return"de-DE";case"space_comma":return"fr-FR";case"system":return;default:return e?.language}}function Xt(e){let t=(i)=>new Intl.DateTimeFormat(i,{hour:"numeric"}).resolvedOptions().hourCycle?.startsWith("h1")??!1;switch(e?.time_format){case"12":return!0;case"24":return!1;case"system":return t(void 0);default:return t(e?.language)}}function we(e){let[t,i]=e.split(":").map(Number);return t*60+i}function ke(e){let t=(e%1440+1440)%1440;return`${String(Math.floor(t/60)).padStart(2,"0")}:${String(t%60).padStart(2,"0")}`}class se{constructor(e,t){this.timeZone=t;this.numbers=new Map;this.lang=e?.language,this.hour12=Xt(e);let i=this.hour12?"h12":"h23";this.clockFmt=new Intl.DateTimeFormat(this.lang,{hour:"numeric",minute:"2-digit",hourCycle:i,timeZone:t}),this.hmFmt=new Intl.DateTimeFormat(this.lang,{hour:"numeric",minute:"2-digit",hourCycle:i,timeZone:"UTC"}),this.dateKeyFmt=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:t}),this.weekdayFmt=new Intl.DateTimeFormat(this.lang,{weekday:"short",timeZone:"UTC"}),this.dayFmt=new Intl.DateTimeFormat(this.lang,{month:"short",day:"numeric",timeZone:"UTC"}),this.longDayFmt=new Intl.DateTimeFormat(this.lang,{weekday:"long",month:"long",day:"numeric",timeZone:"UTC"}),this.numLocale=Gt(e),this.grouping=e?.number_format!=="none"}clock(e){return this.clockFmt.format(e*1000)}hm(e){let t=we(e);return this.hmFmt.format(Date.UTC(2000,0,3,Math.floor(t/60),t%60))}dateKey(e){return this.dateKeyFmt.format(e*1000)}weekday(e){return this.weekdayFmt.format(Date.UTC(2001,0,1+e))}weekdayOf(e){return(te(e).getUTCDay()+6)%7}day(e){return this.dayFmt.format(te(e))}longDay(e){return this.longDayFmt.format(te(e))}when(e,t){let i=this.dateKey(t),s=this.dateKey(e);if(s===i)return this.clock(e);if(s===ie(i,1))return`Tomorrow ${this.clock(e)}`;if(s===ie(i,-1))return`Yesterday ${this.clock(e)}`;if(e-t<6*Wt&&e>t)return`${this.weekday(this.weekdayOf(s))} ${this.clock(e)}`;return`${this.day(s)} ${this.clock(e)}`}number(e,t=0){let i=this.numbers.get(t);if(!i)i=new Intl.NumberFormat(this.numLocale,{minimumFractionDigits:t,maximumFractionDigits:t,useGrouping:this.grouping}),this.numbers.set(t,i);let s=i.format(e);return/^-0([.,]0*)?$/.test(s)?s.slice(1):s}weight(e,t){return`${this.number(W(e,t),$e(t))} ${t}`}}function te(e){let[t,i,s]=e.split("-").map(Number);return new Date(Date.UTC(t,i-1,s))}function ie(e,t){let i=te(e);return i.setUTCDate(i.getUTCDate()+t),i.toISOString().slice(0,10)}function ot(e){let t=Math.floor(e/60);if(t<1)return"<1 min";if(t<60)return`${t} min`;let i=Math.floor(t/60),s=t%60;return s===0?`${i} h`:`${i} h ${s} min`}function v(e){return`${e} ${e===1?"scoop":"scoops"}`}function at(e,t,i){switch(e){case"fed":return{text:t?`Fed ${i.clock(t.at)}`:"Fed",tone:"ok",icon:"mdi:check-circle"};case"feeding":return{text:"Feeding…",tone:"info",icon:"mdi:rotate-right"};case"waiting":return{text:"Waiting for feeder",tone:"warn",icon:"mdi:wifi-off"};case"failed":return{text:"Failed",tone:"bad",icon:"mdi:alert-circle"};case"missed":return{text:"Missed",tone:"bad",icon:"mdi:clock-alert-outline"};case"skipped":return{text:"Skipped",tone:"muted",icon:"mdi:debug-step-over"};case"off":return{text:"Off today",tone:"muted",icon:"mdi:power"};case"paused":return{text:"Paused",tone:"muted",icon:"mdi:pause-circle-outline"};case"not_today":return{text:"Not today",tone:"muted",icon:"mdi:calendar-remove-outline"};case"upcoming":return{text:"Upcoming",tone:"neutral",icon:"mdi:clock-outline"}}}function qt(e,t){return e.result==="ok"?{text:`Fed ${t.clock(e.at)}`,tone:"ok",icon:"mdi:check-circle"}:{text:"Failed",tone:"bad",icon:"mdi:alert-circle"}}function Yt(e){if(e==="upcoming"||e==="waiting")return"skip";if(e==="skipped")return"unskip";return null}var Zt={schedule:"Schedule",card:"From the card",service:"Automation",feeder_button:"Feeder button",other:"At the feeder"};function re(e){return Zt[e]}function oe(e){if(e==="offline")return"The feeder was offline.";if(e==="no_confirmation")return"The feeder did not confirm it. Check the bowl.";return"The feed was not confirmed."}function ne(e){if(e.label)return e.label;return e.source==="schedule"?"Meal":"Extra feed"}function E(e){return e.label||"Meal"}function lt(e,t,i){let s=e.recent.filter((l)=>t.dateKey(l.at)===e.today.date),n=new Map(s.map((l)=>[l.id,l])),r=[],a=new Set;for(let l of e.meals){if(l.status==="not_today")continue;let g=l.feed_id?n.get(l.feed_id):void 0;if(l.feed_id)a.add(l.feed_id);r.push({key:`meal:${l.id}`,at:l.due_at,title:E(l),scoops:g?.scoops??l.scoops,grams:g?.grams??l.scoops*e.settings.grams_per_scoop,...Jt(l,i)?{status:Qt(l.next_at,t,i),skip:null}:{status:at(l.status,g,t),skip:Yt(l.status)},meal:l,feed:g??null,source:null})}for(let l of s){if(a.has(l.id))continue;r.push({key:`feed:${l.id}`,at:l.at,title:ne(l),scoops:l.scoops,grams:l.grams,status:qt(l,t),meal:null,feed:l,source:l.source==="schedule"?null:l.source,skip:null})}let d=e.feeding;if(d&&!d.meal_id&&!n.has(d.feed_id))r.push({key:`feed:${d.feed_id}`,at:d.started_at,title:ne({label:"",source:d.source}),scoops:d.scoops,grams:d.scoops*e.settings.grams_per_scoop,status:at("feeding",void 0,t),meal:null,feed:null,source:d.source==="schedule"?null:d.source,skip:null});return r.sort((l,g)=>l.at-g.at||l.key.localeCompare(g.key))}function Jt(e,t){return e.status==="upcoming"&&e.due_at<=t}function Qt(e,t,i){if(e===null)return{text:"Not today",tone:"muted",icon:"mdi:calendar-clock"};let n=t.dateKey(e),r=ie(t.dateKey(i),1);return{text:n===r?"Starts tomorrow":`Starts ${t.weekday(t.weekdayOf(n))}`,tone:"muted",icon:"mdi:calendar-clock"}}function dt(e,t,i){if(e.scoops===0)return e.planned_scoops>0?`Nothing fed yet · ${e.planned_scoops} planned`:"Nothing fed yet";let s=`${v(e.scoops)} · ${i.weight(e.grams,t.mass_unit)}`;return e.planned_scoops>0?`${s} of ${e.planned_scoops} planned`:s}function ct(e,t,i){if(!e.schedule_enabled)return{title:"Schedule paused",detail:"Meals are not fed until the schedule is on.",countdown:"",state:"paused"};if(!e.meals.length)return{title:"No meals",detail:"Add a meal to feed on a schedule.",countdown:"",state:"none"};let s=e.next_meal;if(!s)return{title:"No meals on",detail:"Every meal is switched off.",countdown:"",state:"all_off"};let n=t.weight(s.scoops*e.settings.grams_per_scoop,e.settings.mass_unit);return{title:s.label||"Next meal",detail:`${t.when(s.at,i)} · ${v(s.scoops)} · ${n}`,countdown:s.at-i<60?"due now":`in ${ot(s.at-i)}`,state:"next"}}function pt(e,t){let i=[...e].sort().join("");if(i==="0123456")return"Every day";if(i==="01234")return"Weekdays";if(i==="56")return"Weekends";return[...e].sort().map((s)=>t.weekday(s)).join(", ")}function ht(e,t,i){if(t<=e)return 1;return Math.min(Math.max((i-e)/(t-e),0),1)}function D(e){if(e&&typeof e==="object"){let t=e;return{code:typeof t.code==="string"?t.code:"",message:typeof t.message==="string"&&t.message?t.message:"The request failed."}}return{code:"",message:e===3?"Home Assistant is offline.":"The request failed."}}function ut(e,t){if(e==="busy")return"A feed is running. Try again when it ends.";if(e==="offline")return"The feeder is offline. Check its power and Wi-Fi.";return t}function ei(e){let t=e;while(t){if(t instanceof Element&&t.localName==="hui-root")return t.shadowRoot?.querySelector(".header")??void 0;t=t instanceof ShadowRoot?t.host:t.parentNode}return}function mt(e){let t=ei(e);if(!t)return()=>{};let i=new ResizeObserver(()=>e.style.setProperty("--pf-header",`${t.offsetHeight}px`));return i.observe(t),()=>{i.disconnect(),e.style.removeProperty("--pf-header")}}class U{constructor(){}start(e){this.stop(),e();let t=400,i=()=>{e(),t=Math.max(60,t*0.8),this.timer=setTimeout(i,t)};this.timer=setTimeout(i,t)}stop(){clearTimeout(this.timer),this.timer=void 0}}function M(e){let t=(r)=>({down:(a)=>{if(a.button!==0)return;a.currentTarget.setPointerCapture(a.pointerId),e.hold.start(()=>e.change(r))},click:(a)=>a.detail===0&&e.change(r)}),i=()=>e.hold.stop(),s=t(-1),n=t(1);return o`<div class="stepper">
    <button class="icon-btn" aria-label=${`Lower ${e.label}`} ?disabled=${!e.canLower} @pointerdown=${s.down}
      @pointerup=${i} @pointercancel=${i} @lostpointercapture=${i} @click=${s.click}>
      <ha-icon icon="mdi:minus"></ha-icon>
    </button>
    <span class="value num" aria-label=${e.label} aria-live="polite">${e.value}</span>
    <button class="icon-btn" aria-label=${`Raise ${e.label}`} ?disabled=${!e.canRaise} @pointerdown=${n.down}
      @pointerup=${i} @pointercancel=${i} @lostpointercapture=${i} @click=${n.click}>
      <ha-icon icon="mdi:plus"></ha-icon>
    </button>
  </div>`}var H=f`
  .stepper {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .stepper .value {
    flex: 1;
    min-width: 64px;
    text-align: center;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.15;
  }
  .stepper .icon-btn {
    width: 48px;
    height: 48px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
`;var ft=f`
  :host {
    --pf-bg: var(--ha-card-background, var(--card-background-color, #fff));
    --pf-text: var(--primary-text-color, #212121);
    --pf-text-2: var(--secondary-text-color, #727272);
    --pf-text-3: var(--disabled-text-color, #bdbdbd);
    --pf-accent: var(--primary-color, #03a9f4);
    --pf-on-accent: var(--text-primary-color, #fff);
    --pf-red: var(--error-color, #db4437);
    --pf-amber: var(--warning-color, #ffa600);
    --pf-green: var(--success-color, #43a047);
    --pf-hairline: var(--divider-color, rgba(0, 0, 0, 0.12));
    --pf-surface: color-mix(in srgb, var(--pf-text) 4%, var(--pf-bg));
    --pf-raised: color-mix(in srgb, var(--pf-text) 8%, var(--pf-bg));
    --pf-press: color-mix(in srgb, var(--pf-text) 14%, var(--pf-bg));
    --pf-accent-soft: color-mix(in srgb, var(--pf-accent) 16%, var(--pf-bg));
    --pf-radius: var(--ha-card-border-radius, 12px);
    --pf-radius-inner: 10px;
    --pf-gap: 12px;
    display: block;
    color: var(--pf-text);
    font-family: var(--ha-font-family-body, var(--mdc-typography-font-family, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif));
    -webkit-font-smoothing: antialiased;
    -webkit-tap-highlight-color: transparent;
  }
`,y=f`
  * {
    box-sizing: border-box;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  h2,
  h3 {
    margin: 0;
  }
  button {
    font: inherit;
    color: inherit;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }
  button:focus-visible,
  [role="button"]:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--pf-accent);
    outline-offset: 2px;
  }
  .section {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--pf-text-2);
  }
  .pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 18px;
    border: 1px solid var(--pf-hairline);
    border-radius: 999px;
    background: var(--pf-raised);
    color: var(--pf-text);
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    --mdc-icon-size: 20px;
  }
  .pill:active {
    background: var(--pf-press);
  }
  .pill.primary {
    background: var(--pf-accent);
    border-color: var(--pf-accent);
    color: var(--pf-on-accent);
  }
  .pill.danger {
    background: var(--pf-red);
    border-color: var(--pf-red);
    color: #fff;
  }
  .pill.small {
    min-height: 36px;
    padding: 0 14px;
    font-size: 14px;
  }
  .pill:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .icon-btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--pf-raised);
    color: var(--pf-text);
    cursor: pointer;
    --mdc-icon-size: 22px;
  }
  .icon-btn:active {
    background: var(--pf-press);
  }
  .icon-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  /* An on/off switch: a button with role="switch". */
  .switch {
    position: relative;
    flex: none;
    width: 52px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: var(--pf-press);
    cursor: pointer;
    transition: background 0.15s;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 4px;
    left: 4px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    transition: transform 0.15s;
  }
  .switch[aria-checked="true"] {
    background: var(--pf-accent);
  }
  .switch[aria-checked="true"]::after {
    transform: translateX(20px);
  }
  .switch:disabled {
    opacity: 0.5;
    cursor: default;
  }
  @media (prefers-reduced-motion: reduce) {
    .switch,
    .switch::after {
      transition: none;
    }
  }
  .tone-ok {
    --tone: var(--pf-green);
  }
  .tone-warn {
    --tone: var(--pf-amber);
  }
  .tone-bad {
    --tone: var(--pf-red);
  }
  .tone-info {
    --tone: var(--pf-accent);
  }
  .tone-muted {
    --tone: var(--pf-text-3);
  }
  .tone-neutral {
    --tone: var(--pf-text-2);
  }
  .panel {
    border-radius: var(--pf-radius);
    background: var(--pf-surface);
    border: 1px solid var(--pf-hairline);
  }
  input[type="text"] {
    width: 100%;
    min-height: 48px;
    padding: 0 14px;
    border-radius: var(--pf-radius-inner);
    border: 1px solid var(--pf-hairline);
    background: var(--pf-bg);
    color: var(--pf-text);
    font: inherit;
    font-size: 16px;
  }
  input::placeholder {
    color: var(--pf-text-3);
  }
  .error {
    padding: 10px 14px;
    border-radius: var(--pf-radius-inner);
    background: color-mix(in srgb, var(--pf-red) 14%, transparent);
    color: var(--pf-red);
    font-size: 14px;
    font-weight: 600;
  }
`;class gt extends _{constructor(){super(...arguments);this.now=0;this.sending=!1;this.resuming=!1;this.error="";this._scoops=1;this._hold=new U}static properties={snapshot:{attribute:!1},fmt:{attribute:!1},now:{attribute:!1},sending:{attribute:!1},resuming:{attribute:!1},error:{attribute:!1},_scoops:{state:!0}};disconnectedCallback(){super.disconnectedCallback(),this._hold.stop()}_emit(e,t){this.dispatchEvent(new CustomEvent(e,{detail:t}))}render(){let e=this.snapshot,t=ct(e,this.fmt,this.now);return o`<section class="hero panel">
      <div class="next ${t.state}">
        <div class="next-head">
          <span class="section">${t.state==="next"?"Next meal":"Schedule"}</span>
          ${t.countdown?o`<span class="countdown num">${t.countdown}</span>`:c}
        </div>
        <div class="next-title">${t.title}</div>
        <div class="next-detail num">${t.detail}</div>
        ${t.state==="paused"?o`<button class="pill small" ?disabled=${this.resuming} @click=${()=>this._emit("resume")}>
              <ha-icon icon="mdi:play"></ha-icon>Resume schedule
            </button>`:t.state!=="next"?o`<button class="pill small" @click=${()=>this._emit("schedule")}>
                <ha-icon icon=${t.state==="none"?"mdi:plus":"mdi:calendar-clock"}></ha-icon>${t.state==="none"?"Add a meal":"Open schedule"}
              </button>`:c}
      </div>
      ${e.feeding?this._feeding():this._feedNow()}
    </section>`}_feedNow(){let e=this.snapshot,t=e.settings.max_scoops,i=Math.min(this._scoops,t),s=!e.feeder.online;return o`<div class="feed">
      ${M({label:"scoops",value:o`${v(i)}<small>≈${this.fmt.weight(i*e.settings.grams_per_scoop,e.settings.mass_unit)}</small>`,change:(n)=>this._scoops=Math.min(Math.max(Math.min(this._scoops,t)+n,1),t),canLower:i>1,canRaise:i<t,hold:this._hold})}
      <button class="pill primary go" ?disabled=${s||this.sending} aria-busy=${this.sending?"true":"false"}
        @click=${()=>this._emit("feed",i)}>
        <ha-icon icon="mdi:bowl-mix"></ha-icon>${this.sending?"Starting…":"Feed now"}
      </button>
      ${s&&!this.error?o`<div class="note" role="status">The feeder is offline. Feed now works when it is back.</div>`:c}
      ${this.error?o`<div class="error" role="alert">${this.error}</div>`:c}
    </div>`}_feeding(){let e=this.snapshot.feeding,t=Math.max(e.ends_at-e.started_at,1),i=Math.min(Math.max(this.now-e.started_at,0),t),s=Math.ceil(e.ends_at-this.now),n=e.meal_id?this.snapshot.meals.find((a)=>a.id===e.meal_id):void 0,r=n?.label?`${n.label}: `:"";return o`<div class="feeding" role="status">
      <div class="feeding-head">
        <ha-icon icon="mdi:rotate-right" class="spin"></ha-icon>
        <span class="feeding-title">Feeding ${r}${v(e.scoops)}…</span>
        <span class="feeding-left num">${s>0?`${s} s`:"Confirming…"}</span>
      </div>
      <div class="bar" style="--p:${ht(e.started_at,e.ends_at,this.now)}">
        <span style="animation-duration:${t}s;animation-delay:-${i}s"></span>
      </div>
    </div>`}static styles=[y,H,f`
      :host {
        display: block;
        container-type: inline-size;
      }
      .hero {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 16px;
      }
      .next {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
      }
      .next-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        align-self: stretch;
      }
      .countdown {
        font-size: 15px;
        font-weight: 600;
        color: var(--pf-accent);
      }
      .next-title {
        font-size: 26px;
        font-weight: 600;
        line-height: 1.2;
      }
      .next.paused .next-title {
        color: var(--pf-amber);
      }
      .next-detail {
        font-size: 16px;
        color: var(--pf-text-2);
      }
      .next .pill {
        margin-top: 8px;
      }
      .feed {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        align-items: center;
        gap: 12px;
        padding-top: 16px;
        border-top: 1px solid var(--pf-hairline);
      }
      .feed .note,
      .feed .error {
        grid-column: 1 / -1;
      }
      .stepper .value {
        display: flex;
        flex-direction: column;
        font-size: 19px;
      }
      .stepper small {
        font-size: 13px;
        font-weight: 500;
        color: var(--pf-text-2);
      }
      .go {
        min-height: 56px;
        font-size: 18px;
        --mdc-icon-size: 24px;
      }
      .note {
        padding: 10px 14px;
        border-radius: var(--pf-radius-inner);
        background: color-mix(in srgb, var(--pf-amber) 14%, transparent);
        color: var(--pf-text);
        font-size: 14px;
      }
      .feeding {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 16px;
        border-top: 1px solid var(--pf-hairline);
      }
      .feeding-head {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 32px;
        color: var(--pf-accent);
        --mdc-icon-size: 24px;
      }
      .feeding-title {
        flex: 1;
        font-size: 18px;
        font-weight: 600;
        color: var(--pf-text);
      }
      .feeding-left {
        font-size: 15px;
        font-weight: 600;
        color: var(--pf-text-2);
      }
      .bar {
        height: 10px;
        border-radius: 999px;
        background: var(--pf-raised);
        overflow: hidden;
      }
      .bar span {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--pf-accent);
        transform-origin: left;
        animation: fill linear forwards;
      }
      @keyframes fill {
        from {
          transform: scaleX(0);
        }
        to {
          transform: scaleX(1);
        }
      }
      .spin {
        animation: spin 1.2s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .spin {
          animation: none;
        }
        .bar span {
          animation: none;
          transform: scaleX(var(--p));
        }
      }
      @container (max-width: 380px) {
        .feed {
          grid-template-columns: minmax(0, 1fr);
        }
      }
    `]}b("petkit-feed-panel",gt);function ti(e,t){let i=Math.max(e,1)/Math.max(t,1),s=10**Math.floor(Math.log10(i)),n=i/s;return Math.max((n<=1?1:n<=2?2:n<=5?5:10)*s,1)}function _t(e,t=3){let i=Math.max(4,...e.map((d)=>d.scheduled_scoops+d.extra_scoops)),s=ti(i,t),n=Math.ceil(i/s)*s,r=[];for(let d=0;d<=n;d+=s)r.push(d);let a=(d)=>d/n*100;return{max:n,ticks:r,bars:e.map((d)=>({day:d,scheduled:a(d.scheduled_scoops),extra:a(d.extra_scoops),trouble:d.failed>0||d.missed>0}))}}function vt(e){let t=e.slice(0,-1).filter((i)=>i.scoops>0||i.failed>0||i.missed>0);if(!t.length)return null;return t.reduce((i,s)=>i+s.scoops,0)/t.length}class xt extends _{constructor(){super(...arguments);this.days=null;this.error="";this.selected=null;this.feeds=null;this.feedsError="";this.unit="g";this._chart=null}static properties={days:{attribute:!1},error:{attribute:!1},selected:{attribute:!1},feeds:{attribute:!1},feedsError:{attribute:!1},fmt:{attribute:!1},unit:{attribute:!1}};willUpdate(e){if(e.has("days"))this._chart=this.days?_t(this.days):null}_pick(e){this.dispatchEvent(new CustomEvent("pick",{detail:e===this.selected?null:e}))}render(){let e=this.days?vt(this.days):null;return o`<section class="history panel">
      <div class="head">
        <h3 class="section">Last 14 days</h3>
        <span class="legend">
          <span class="key sched"></span>Meals<span class="key extra"></span>Extra<span class="key trouble"></span>Failed or missed
        </span>
      </div>
      ${this.error?o`<div class="empty">${this.error}</div>`:this._chart?this._bars(this._chart):o`<div class="empty chart-space">Loading…</div>`}
      ${this.selected?this._day(this.selected):o`<div class="hint">
          ${e!==null?o`<span class="num">Average ${this.fmt.number(e,1)} scoops a day.</span> `:c}Tap a day to see its feeds.
        </div>`}
    </section>`}_bars(e){let t=e.bars.length-1;return o`<div class="chart">
      <div class="grid">
        ${e.ticks.map((i)=>o`<span class="tick num" style="bottom:${i/e.max*100}%">${i}</span>`)}
      </div>
      <div class="bars">
        ${e.bars.map((i,s)=>{let n=i.day,r=n.scheduled_scoops+n.extra_scoops,a=`${this.fmt.longDay(n.date)}: ${v(r)}`;return o`<button class="day ${this.selected===n.date?"on":""} ${s===t?"today":""}"
            aria-label=${a} aria-pressed=${this.selected===n.date?"true":"false"} data-date=${n.date}
            @click=${()=>this._pick(n.date)}>
            <span class="plot">
              ${i.trouble?o`<span class="mark" style="bottom:${i.scheduled+i.extra}%"></span>`:c}
              <span class="stack">
                <span class="fill" style="height:${i.scheduled+i.extra}%">
                  <span class="seg extra" style="flex-grow:${n.extra_scoops}"></span>
                  <span class="seg sched" style="flex-grow:${n.scheduled_scoops}"></span>
                </span>
              </span>
            </span>
            <span class="wd">${s===t?"Today":this.fmt.weekday(this.fmt.weekdayOf(n.date)).slice(0,2)}</span>
            <span class="dn num">${s===t?"":Number(n.date.slice(8))}</span>
          </button>`})}
      </div>
    </div>`}_day(e){let t=this.days?.find((s)=>s.date===e),i=[];if(t){if(t.scheduled_scoops)i.push(`${t.scheduled_scoops} from meals`);if(t.extra_scoops)i.push(`${t.extra_scoops} extra`);if(t.failed)i.push(`${t.failed} failed`);if(t.missed)i.push(`${t.missed} missed`)}return o`<div class="detail">
      <div class="detail-head">
        <div>
          <div class="detail-title">${this.fmt.longDay(e)}</div>
          ${t?o`<div class="detail-sub num">${[`${v(t.scoops)} · ${this.fmt.weight(t.grams,this.unit)}`,...i].join(" · ")}</div>`:c}
        </div>
        <button class="icon-btn close" aria-label="Close day" @click=${()=>this._pick(e)}><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      ${this.feedsError?o`<div class="empty">${this.feedsError}</div>`:this.feeds===null?o`<div class="empty">Loading…</div>`:this.feeds.length?o`<ol class="feeds">${this.feeds.map((s)=>this._feed(s))}</ol>`:o`<div class="empty">No feeds this day.</div>`}
    </div>`}_feed(e){let t=e.result==="ok";return o`<li class="feed">
      <span class="time num">${this.fmt.clock(e.at)}</span>
      <div class="what">
        <div class="title">${ne(e)}</div>
        ${e.source!=="schedule"?o`<div class="src">${re(e.source)}</div>`:c}
        ${!t?o`<div class="flag bad">${oe(e.reason)}</div>`:e.food_low?o`<div class="flag warn">Food was low</div>`:c}
      </div>
      <span class="amount num">${v(e.scoops)} · ${this.fmt.weight(e.grams,this.unit)}</span>
      <ha-icon class=${t?"ok":"bad"} icon=${t?"mdi:check-circle":"mdi:alert-circle"}></ha-icon>
    </li>`}static styles=[y,f`
      :host {
        display: block;
        min-height: 0;
      }
      .history {
        display: flex;
        flex-direction: column;
        gap: 10px;
        height: 100%;
        padding: 12px 16px 14px;
      }
      .head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 4px 12px;
      }
      .legend {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--pf-text-2);
      }
      .key {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        margin-left: 6px;
      }
      .key.sched,
      .seg.sched {
        background: var(--pf-accent);
      }
      .key.extra,
      .seg.extra {
        background: color-mix(in srgb, var(--pf-accent) 40%, var(--pf-bg));
      }
      .key.trouble {
        border-radius: 50%;
        background: var(--pf-red);
      }
      .chart {
        position: relative;
        display: flex;
        flex-direction: column;
        flex: 1 0 auto;
        max-height: 380px;
        padding-left: 22px;
      }
      .grid {
        position: absolute;
        inset: 0 0 34px 0;
        pointer-events: none;
      }
      .tick {
        position: absolute;
        left: 0;
        right: 0;
        transform: translateY(50%);
        font-size: 11px;
        line-height: 1;
        color: var(--pf-text-2);
      }
      .tick::after {
        content: "";
        position: absolute;
        left: 22px;
        right: 0;
        top: 50%;
        border-top: 1px solid var(--pf-hairline);
      }
      .bars {
        flex: 1 0 auto;
        display: grid;
        grid-template-columns: repeat(14, minmax(0, 1fr));
        gap: 2px;
      }
      .day {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: none;
        cursor: pointer;
        min-width: 0;
      }
      .plot {
        position: relative;
        display: flex;
        justify-content: center;
        flex: 1 0 140px;
      }
      .stack {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        width: min(70%, 26px);
        height: 100%;
      }
      .fill {
        display: flex;
        flex-direction: column;
        border-radius: 4px 4px 0 0;
        overflow: hidden;
      }
      .seg {
        flex: 0 1 0;
        min-height: 0;
      }
      .mark {
        position: absolute;
        left: 50%;
        width: 8px;
        height: 8px;
        margin: 0 0 4px -4px;
        border-radius: 50%;
        background: var(--pf-red);
      }
      .wd,
      .dn {
        height: 16px;
        font-size: 11px;
        line-height: 16px;
        color: var(--pf-text-2);
        text-align: center;
        white-space: nowrap;
      }
      .wd {
        margin-top: 2px;
      }
      .day.today .wd {
        font-weight: 700;
        color: var(--pf-text);
      }
      .day.on {
        background: var(--pf-accent-soft);
      }
      .day.on .wd,
      .day.on .dn {
        color: var(--pf-text);
        font-weight: 700;
      }
      .day:active {
        background: var(--pf-raised);
      }
      .hint {
        font-size: 14px;
        color: var(--pf-text-2);
      }
      .detail {
        display: flex;
        flex-direction: column;
        min-height: 0;
        padding-top: 10px;
        border-top: 1px solid var(--pf-hairline);
      }
      .detail-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }
      .detail-title {
        font-size: 16px;
        font-weight: 600;
      }
      .detail-sub {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .close {
        width: 36px;
        height: 36px;
        --mdc-icon-size: 18px;
      }
      .feeds {
        margin: 6px 0 0;
        padding: 0;
        list-style: none;
        overflow: auto;
      }
      .feed {
        display: grid;
        grid-template-columns: 72px minmax(0, 1fr) auto 20px;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        border-top: 1px solid var(--pf-hairline);
        font-size: 14px;
      }
      .time {
        font-weight: 600;
      }
      .title {
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .src {
        font-size: 12px;
        color: var(--pf-text-2);
      }
      .amount {
        color: var(--pf-text-2);
        white-space: nowrap;
      }
      .flag {
        font-size: 12px;
        font-weight: 500;
      }
      .flag.bad,
      ha-icon.bad {
        color: var(--pf-red);
      }
      .flag.warn {
        color: var(--pf-amber);
      }
      ha-icon {
        --mdc-icon-size: 18px;
      }
      ha-icon.ok {
        color: var(--pf-green);
      }
      .empty {
        padding: 16px 0;
        color: var(--pf-text-2);
        text-align: center;
      }
      .chart-space {
        min-height: 174px;
        display: grid;
        place-items: center;
      }
    `]}b("petkit-history",xt);function bt(e,t){return(e+t*60+1440)%1440}function yt(e,t){let i=Math.floor(e/60),s=e%60,n=t>0?Math.floor(s/5)*5+5:Math.ceil(s/5)*5-5;return i*60+(n+60)%60}function Se(e,t){return e>=720===t?e:(e+720)%1440}var $t=[0,1,2,3,4,5,6];class wt extends _{constructor(){super(...arguments);this.meal=null;this._minutes=480;this._scoops=1;this._days=[...$t];this._enabled=!0;this._label="";this._confirmDelete=!1;this._busy=!1;this._error="";this._hold=new U;this._submit=()=>{let e={time:ke(this._minutes),scoops:this._scoops,days:this._days,enabled:this._enabled,label:this._label.trim()};if(this.meal)e.meal_id=this.meal.id;this._run(()=>this.save(e))};this._delete=()=>{if(this.meal)this._run(()=>this.deleteMeal(this.meal.id))}}static properties={meal:{attribute:!1},settings:{attribute:!1},fmt:{attribute:!1},_minutes:{state:!0},_scoops:{state:!0},_days:{state:!0},_enabled:{state:!0},_label:{state:!0},_confirmDelete:{state:!0},_busy:{state:!0},_error:{state:!0}};connectedCallback(){super.connectedCallback();let e=this.meal;if(!e)return;this._minutes=we(e.time),this._scoops=e.scoops,this._days=[...e.days],this._enabled=e.enabled,this._label=e.label}disconnectedCallback(){super.disconnectedCallback(),this._hold.stop()}_toggleDay(e){this._days=this._days.includes(e)?this._days.filter((t)=>t!==e):[...this._days,e].sort()}async _run(e){if(this._busy)return;this._busy=!0,this._error="";try{await e()}catch(t){this._error=String(t)}finally{this._busy=!1}}_close(){this.dispatchEvent(new CustomEvent("close"))}render(){let e=this.settings.mass_unit,t=this.settings.max_scoops,i=this._minutes>=720;return o`<div class="form">
      <div class="top">
        <button class="icon-btn" aria-label="Back" @click=${this._close}><ha-icon icon="mdi:arrow-left"></ha-icon></button>
        <h2>${this.meal?`Change ${E(this.meal)}`:"New meal"}</h2>
      </div>
      <div class="fields">
        <section class="field time">
          <h3 class="section">Time</h3>
          <div class="clock num" aria-label="Meal time">${this.fmt.hm(ke(this._minutes))}</div>
          <div class="time-steps">
            ${M({label:"hour",value:"Hour",change:(s)=>this._minutes=bt(this._minutes,s),canLower:!0,canRaise:!0,hold:this._hold})}
            ${M({label:"minutes",value:"Min",change:(s)=>this._minutes=yt(this._minutes,s),canLower:!0,canRaise:!0,hold:this._hold})}
            ${this.fmt.hour12?o`<div class="seg" role="group" aria-label="AM or PM">
                  <button class="chip ${i?"":"on"}" aria-pressed=${i?"false":"true"} @click=${()=>this._minutes=Se(this._minutes,!1)}>AM</button>
                  <button class="chip ${i?"on":""}" aria-pressed=${i?"true":"false"} @click=${()=>this._minutes=Se(this._minutes,!0)}>PM</button>
                </div>`:c}
          </div>
        </section>
        <section class="field">
          <h3 class="section">Amount</h3>
          ${M({label:"meal scoops",value:o`${v(this._scoops)}<small>${this.fmt.weight(this._scoops*this.settings.grams_per_scoop,e)}</small>`,change:(s)=>this._scoops=Math.min(Math.max(this._scoops+s,1),t),canLower:this._scoops>1,canRaise:this._scoops<t,hold:this._hold})}
        </section>
        <section class="field">
          <h3 class="section">Days</h3>
          <div class="days" role="group" aria-label="Days">
            ${$t.map((s)=>o`<button class="chip day ${this._days.includes(s)?"on":""}" aria-pressed=${this._days.includes(s)?"true":"false"}
                @click=${()=>this._toggleDay(s)}>${this.fmt.weekday(s)}</button>`)}
          </div>
          ${this._days.length?c:o`<div class="hint warn">Pick at least one day.</div>`}
        </section>
        <section class="field">
          <h3 class="section">Label</h3>
          <input type="text" maxlength="30" placeholder="Breakfast, Dinner…" .value=${this._label}
            @input=${(s)=>this._label=s.target.value} />
        </section>
        <section class="field row">
          <div>
            <h3 class="section">On</h3>
            <div class="hint">${this._enabled?"Fed on the days above.":"Kept, but not fed."}</div>
          </div>
          <button class="switch" role="switch" aria-label="Meal on" aria-checked=${this._enabled?"true":"false"}
            @click=${()=>this._enabled=!this._enabled}></button>
        </section>
      </div>
      ${this._error?o`<div class="error" role="alert">${this._error}</div>`:c}
      <div class="footer">
        ${this._confirmDelete?o`<span class="confirm-text">Delete ${E(this.meal)} at ${this.fmt.hm(this.meal.time)}?</span>
              <button class="pill" @click=${()=>this._confirmDelete=!1}>Keep</button>
              <button class="pill danger" ?disabled=${this._busy} @click=${this._delete}>Delete meal</button>`:o`${this.meal?o`<button class="pill delete" ?disabled=${this._busy} @click=${()=>this._confirmDelete=!0}>
                    <ha-icon icon="mdi:delete-outline"></ha-icon>Delete
                  </button>`:c}
              <button class="pill primary save" ?disabled=${this._busy||!this._days.length} @click=${this._submit}>
                ${this._busy?"Saving…":this.meal?"Save":"Add meal"}
              </button>`}
      </div>
    </div>`}static styles=[y,H,f`
      :host {
        display: block;
        container-type: inline-size;
      }
      .form {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      h2 {
        font-size: 20px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .fields {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 0 32px;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px 0;
        border-bottom: 1px solid var(--pf-hairline);
      }
      .field.row {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }
      .clock {
        font-size: 40px;
        font-weight: 600;
        line-height: 1.1;
      }
      .time-steps {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 18px;
        align-items: center;
      }
      .time-steps .stepper .value {
        flex: none;
        min-width: 44px;
        font-size: 14px;
        font-weight: 600;
        color: var(--pf-text-2);
      }
      .stepper .value small {
        display: block;
        font-size: 13px;
        font-weight: 500;
        color: var(--pf-text-2);
      }
      .seg {
        display: flex;
        gap: 6px;
      }
      .chip {
        min-width: 56px;
        min-height: 44px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid var(--pf-hairline);
        background: var(--pf-raised);
        color: var(--pf-text-2);
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
      }
      .chip.on {
        background: var(--pf-accent);
        border-color: var(--pf-accent);
        color: var(--pf-on-accent);
      }
      .days {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 6px;
      }
      .day {
        min-width: 0;
        padding: 0;
      }
      .hint {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .hint.warn {
        color: var(--pf-amber);
        font-weight: 600;
      }
      .footer {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 10px;
      }
      .confirm-text {
        flex: 1 1 200px;
        font-weight: 600;
      }
      .delete {
        margin-right: auto;
        color: var(--pf-red);
      }
      .save {
        min-width: 140px;
        min-height: 52px;
      }
      @container (min-width: 720px) {
        .fields {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .field.time {
          grid-row: span 2;
        }
      }
    `]}b("petkit-meal-form",wt);var kt=12;class St extends _{constructor(){super(...arguments);this.meals=[];this.enabled=!0;this.adding=!1;this._editing=null;this._pending=new Set;this._error="";this._save=async(e)=>{await this.run({type:"petkit_feeder/save_meal",...e}),this._editing=null};this._remove=async(e)=>{await this.run({type:"petkit_feeder/delete_meal",meal_id:e}),this._editing=null}}static properties={meals:{attribute:!1},enabled:{attribute:!1},settings:{attribute:!1},fmt:{attribute:!1},_editing:{state:!0},_pending:{state:!0},_error:{state:!0}};connectedCallback(){if(super.connectedCallback(),this.adding)this._editing="new"}willUpdate(e){if(e.has("meals")&&this._editing&&this._editing!=="new"&&!this.meals.some((t)=>t.id===this._editing))this._editing=null,this._error="That meal was deleted on another screen."}async _once(e,t){if(this._pending.has(e))return;this._pending=new Set(this._pending).add(e),this._error="";try{await this.run(t)}catch(i){this._error=String(i)}finally{let i=new Set(this._pending);i.delete(e),this._pending=i}}_toggle(e){this._once(`meal:${e.id}`,{type:"petkit_feeder/save_meal",meal_id:e.id,time:e.time,scoops:e.scoops,days:e.days,enabled:!e.enabled,label:e.label})}_open(e){this._error="",this._editing=e}render(){let e=this._editing&&this._editing!=="new"?this.meals.find((i)=>i.id===this._editing):void 0;if(this._editing==="new"||e)return o`<div class="sheet panel">
        <petkit-meal-form .meal=${e??null} .settings=${this.settings} .fmt=${this.fmt} .save=${this._save}
          .deleteMeal=${this._remove} @close=${()=>this._editing=null}></petkit-meal-form>
      </div>`;let t=this.meals.length>=kt;return o`<div class="sheet panel">
      <div class="top">
        <button class="icon-btn" aria-label="Close" @click=${()=>this.dispatchEvent(new CustomEvent("close"))}>
          <ha-icon icon="mdi:arrow-left"></ha-icon>
        </button>
        <h2>Schedule</h2>
        <span class="master-label">${this.enabled?"On":"Paused"}</span>
        <button class="switch" role="switch" aria-label="Schedule on" aria-checked=${this.enabled?"true":"false"}
          ?disabled=${this._pending.has("schedule")}
          @click=${()=>void this._once("schedule",{type:"petkit_feeder/set_schedule_enabled",enabled:!this.enabled})}></button>
      </div>
      ${this.enabled?c:o`<div class="paused">The schedule is paused: no meal is fed until it is on.</div>`}
      ${this._error?o`<div class="error" role="alert">${this._error}</div>`:c}
      ${this.meals.length?o`<ul class="meals">
            ${N(this.meals,(i)=>i.id,(i)=>this._row(i))}
          </ul>`:o`<div class="empty">No meals yet. Add the first one.</div>`}
      <div class="footer">
        ${t?o`<span class="hint">${kt} meals is the most the feeder keeps.</span>`:c}
        <button class="pill primary add" ?disabled=${t} @click=${()=>this._open("new")}>
          <ha-icon icon="mdi:plus"></ha-icon>Add meal
        </button>
      </div>
    </div>`}_row(e){let t=!e.enabled||!this.enabled;return o`<li class="meal ${t?"off":""}">
      <button class="open" aria-label=${`Change ${E(e)} at ${this.fmt.hm(e.time)}`} @click=${()=>this._open(e.id)}>
        <span class="time num">${this.fmt.hm(e.time)}</span>
        <span class="what">
          <span class="title">${E(e)}</span>
          <span class="sub num">${v(e.scoops)} · ${this.fmt.weight(e.scoops*this.settings.grams_per_scoop,this.settings.mass_unit)} · ${pt(e.days,this.fmt)}</span>
        </span>
        <ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>
      </button>
      <button class="switch" role="switch" aria-label=${`${E(e)} at ${this.fmt.hm(e.time)} on`}
        aria-checked=${e.enabled?"true":"false"} ?disabled=${this._pending.has(`meal:${e.id}`)}
        @click=${()=>this._toggle(e)}></button>
    </li>`}static styles=[y,f`
      :host {
        display: block;
        container-type: inline-size;
      }
      .sheet {
        display: flex;
        flex-direction: column;
        gap: 12px;
        max-width: 960px;
        margin: 0 auto;
        padding: 14px 16px 16px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      h2 {
        flex: 1;
        font-size: 20px;
        font-weight: 600;
      }
      .master-label {
        font-size: 14px;
        font-weight: 600;
        color: var(--pf-text-2);
      }
      .paused {
        padding: 10px 14px;
        border-radius: var(--pf-radius-inner);
        background: color-mix(in srgb, var(--pf-amber) 14%, transparent);
        font-size: 14px;
      }
      .meals {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .meal {
        display: flex;
        align-items: center;
        gap: 12px;
        border-top: 1px solid var(--pf-hairline);
      }
      .meal:last-child {
        border-bottom: 1px solid var(--pf-hairline);
      }
      .open {
        flex: 1;
        display: flex;
        align-items: center;
        gap: 14px;
        min-width: 0;
        min-height: 64px;
        padding: 8px 4px;
        border: 0;
        background: none;
        text-align: left;
        cursor: pointer;
      }
      .open:active {
        background: var(--pf-raised);
      }
      .meal.off .time,
      .meal.off .what {
        opacity: 0.5;
      }
      .time {
        flex: none;
        min-width: 108px;
        font-size: 20px;
        font-weight: 600;
      }
      .what {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .title {
        font-size: 15px;
        font-weight: 600;
      }
      .sub {
        font-size: 13px;
        color: var(--pf-text-2);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      @container (max-width: 520px) {
        .time {
          min-width: 92px;
          font-size: 17px;
        }
        .sub {
          white-space: normal;
        }
      }
      .chev {
        margin-left: auto;
        color: var(--pf-text-3);
      }
      .footer {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 10px;
      }
      .hint {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .add {
        min-height: 52px;
      }
      .empty {
        padding: 24px 0;
        text-align: center;
        color: var(--pf-text-2);
      }
    `]}b("petkit-schedule",St);class Tt extends _{constructor(){super(...arguments);this.buttonEnabled=null;this._name="";this._grams=10;this._changedGrams=!1;this._busy=!1;this._buttonBusy=!1;this._error="";this._hold=new U;this._submit=async()=>{if(this._busy)return;let e={type:"petkit_feeder/set_settings",pet_name:this._name.trim()};if(this._changedGrams)e.grams_per_scoop=Math.round(this._grams*10)/10;this._busy=!0,this._error="";try{await this.run(e),this.dispatchEvent(new CustomEvent("saved"))}catch(t){this._error=String(t)}finally{this._busy=!1}};this._toggleButton=async()=>{if(this._buttonBusy||this.buttonEnabled===null)return;this._buttonBusy=!0,this._error="";try{await this.run({type:"petkit_feeder/set_button_enabled",enabled:!this.buttonEnabled})}catch(e){this._error=String(e)}finally{this._buttonBusy=!1}}}static properties={settings:{attribute:!1},buttonEnabled:{attribute:!1},fmt:{attribute:!1},_name:{state:!0},_grams:{state:!0},_busy:{state:!0},_buttonBusy:{state:!0},_error:{state:!0}};connectedCallback(){super.connectedCallback(),this._name=this.settings.pet_name,this._grams=this.settings.grams_per_scoop}disconnectedCallback(){super.disconnectedCallback(),this._hold.stop()}_close(){this.dispatchEvent(new CustomEvent("close"))}render(){let e=this.settings.mass_unit;return o`<div class="sheet panel">
      <div class="top">
        <button class="icon-btn" aria-label="Close" @click=${this._close}><ha-icon icon="mdi:arrow-left"></ha-icon></button>
        <h2>Settings</h2>
      </div>
      <section class="field">
        <h3 class="section">Pet name</h3>
        <input type="text" maxlength="30" placeholder="Feeder" .value=${this._name}
          @input=${(t)=>this._name=t.target.value} />
        <div class="hint">Shown at the top of the card.</div>
      </section>
      <section class="field">
        <h3 class="section">Amount per scoop</h3>
        ${M({label:"amount per scoop",value:this.fmt.weight(this._grams,e),change:(t)=>{this._grams=ee(this._grams,t,e),this._changedGrams=!0},canLower:this._grams>nt&&ee(this._grams,-1,e)<this._grams,canRaise:this._grams<rt&&ee(this._grams,1,e)>this._grams,hold:this._hold})}
        <div class="hint">
          To weigh one scoop: put an empty bowl on a kitchen scale, feed 1 scoop, and enter the weight. The card uses it for
          every weight it shows.
        </div>
      </section>
      ${this.buttonEnabled!==null?o`<section class="field row">
            <div>
              <h3 class="section">Feeder button</h3>
              <div class="hint">
                ${this.buttonEnabled?"A press on the button on the feeder feeds.":"The button on the feeder does nothing."}
              </div>
            </div>
            <button class="switch" role="switch" aria-label="Feeder button feeds" aria-checked=${this.buttonEnabled?"true":"false"}
              ?disabled=${this._buttonBusy} @click=${this._toggleButton}></button>
          </section>`:c}
      ${this._error?o`<div class="error" role="alert">${this._error}</div>`:c}
      <div class="footer">
        <button class="pill primary save" ?disabled=${this._busy} @click=${this._submit}>${this._busy?"Saving…":"Save"}</button>
      </div>
    </div>`}static styles=[y,H,f`
      :host {
        display: block;
      }
      .sheet {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-width: 640px;
        margin: 0 auto;
        padding: 14px 16px 16px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 4px;
      }
      h2 {
        font-size: 20px;
        font-weight: 600;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px 0;
        border-bottom: 1px solid var(--pf-hairline);
      }
      .field.row {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }
      .stepper {
        max-width: 320px;
      }
      .hint {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .footer {
        display: flex;
        justify-content: flex-end;
        padding-top: 12px;
      }
      .save {
        min-width: 140px;
        min-height: 52px;
      }
    `]}b("petkit-settings",Tt);function ii(e,t){return e!==null&&t.control!==e.control&&t.at-e.at<400&&Math.hypot(t.x-e.x,t.y-e.y)<=24}function si(e){for(let t of e.composedPath()){if(!(t instanceof HTMLElement))continue;if(t.tagName==="BUTTON"||t.getAttribute("role")==="button")return t}return null}function At(e){let t=null,i=(s)=>{if(s.detail===0)return;let n=si(s);if(!n)return;let r={control:n,x:s.clientX,y:s.clientY,at:s.timeStamp};if(ii(t,r)){s.preventDefault(),s.stopImmediatePropagation();return}t=r};return e.addEventListener("click",i,!0),()=>e.removeEventListener("click",i,!0)}function Et(e){return o`<section class="today panel">
    <div class="head">
      <h3 class="section">Today</h3>
      <span class="total num">${e.total}</span>
    </div>
    ${e.rows.length?o`<ol class="rows">
          ${N(e.rows,(t)=>t.key,(t)=>ni(t,e))}
        </ol>`:o`<div class="empty">No meals or feeds today.</div>`}
  </section>`}function ni(e,t){let i=e.meal,s=e.status.tone==="muted";return o`<li class="row ${s?"muted":""}" data-key=${e.key}>
    <span class="time num">${t.fmt.clock(e.at)}</span>
    <span class="dot tone-${e.status.tone}"></span>
    <div class="what">
      <div class="title">${e.title}</div>
      <div class="sub num">${v(e.scoops)} · ${t.fmt.weight(e.grams,t.unit)}${e.source?` · ${re(e.source)}`:""}</div>
      ${e.feed?ri(e.feed):c}
    </div>
    <span class="status tone-${e.status.tone}"><ha-icon icon=${e.status.icon}></ha-icon>${e.status.text}</span>
    ${i&&e.skip==="skip"?o`<button class="pill small skip" ?disabled=${t.busy(i)} @click=${()=>t.skip(i,!0)}>Skip</button>`:c}
    ${i&&e.skip==="unskip"?o`<button class="pill small skip" ?disabled=${t.busy(i)} @click=${()=>t.skip(i,!1)}>Unskip</button>`:c}
  </li>`}function ri(e){if(e.result==="failed")return o`<div class="flag bad">${oe(e.reason)}</div>`;if(e.food_low)return o`<div class="flag warn"><ha-icon icon="mdi:alert-outline"></ha-icon>Food was low: the bowl may have less.</div>`;return c}var Mt=f`
  .today {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 12px 16px 6px;
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding-bottom: 6px;
  }
  .total {
    font-size: 14px;
    font-weight: 600;
    color: var(--pf-text-2);
  }
  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: grid;
    grid-template-columns: 72px 10px minmax(0, 1fr) auto auto;
    align-items: center;
    column-gap: 10px;
    min-height: 56px;
    padding: 6px 0;
    border-top: 1px solid var(--pf-hairline);
  }
  .row.muted .time,
  .row.muted .what {
    opacity: 0.55;
  }
  .time {
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--tone);
  }
  .what {
    min-width: 0;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .sub {
    font-size: 13px;
    color: var(--pf-text-2);
  }
  .flag {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 2px;
    font-size: 13px;
    font-weight: 500;
    --mdc-icon-size: 15px;
  }
  .flag.warn {
    color: var(--pf-amber);
  }
  .flag.bad {
    color: var(--pf-red);
  }
  .status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    font-weight: 600;
    color: var(--tone);
    white-space: nowrap;
    --mdc-icon-size: 17px;
  }
  .status.tone-muted {
    color: var(--pf-text-2);
  }
  .skip {
    min-width: 84px;
  }
  .row:not(:has(.skip)) .status {
    grid-column: 4 / 6;
    justify-self: end;
  }
  .empty {
    padding: 20px 0;
    color: var(--pf-text-2);
    text-align: center;
  }
  @container (max-width: 460px) {
    .row {
      grid-template-columns: 70px 8px minmax(0, 1fr) auto;
      column-gap: 8px;
      row-gap: 4px;
    }
    .status {
      grid-column: 3;
      grid-row: 2;
    }
    .row:not(:has(.skip)) .status {
      grid-column: 4;
      grid-row: 1;
    }
    /* A note needs the width of the row: the status goes under it. */
    .row:has(.flag) .what {
      grid-column: 3 / -1;
    }
    .row:has(.flag) .status {
      grid-column: 3;
      grid-row: 2;
      justify-self: start;
    }
    .skip {
      grid-column: 4;
      grid-row: 1 / 3;
      min-width: 0;
    }
  }
`;var oi=5000,ai=14,Te=()=>Date.now()/1000;class Ct extends _{constructor(){super(...arguments);this._snapshot=null;this._fmt=new se(void 0,Intl.DateTimeFormat().resolvedOptions().timeZone);this._fmtKey="";this._days=null;this._daysError="";this._daysKey="";this._daysLoading=!1;this._selected=null;this._feeds=null;this._feedsError="";this._sheet=null;this._pending=new Set;this._feedError="";this._now=Te();this._period=0;this._notice="";this._error="";this._onReconnect=()=>{this._unsubscribe=void 0,this._daysKey="",this._subscribe()};this._pick=(e)=>{if(this._selected=e.detail,this._feeds=null,this._feedsError="",e.detail)this._loadFeeds(e.detail)};this._run=async(e)=>{if(!this._hass)throw"Home Assistant is offline.";try{await this._hass.callWS(e)}catch(t){throw D(t).message}};this._feed=(e)=>{this._feedError="",this._once("feed",async()=>{if(!this._hass)return;try{await this._hass.callWS({type:"petkit_feeder/feed",scoops:e.detail})}catch(t){let i=D(t);this._feedError=ut(i.code,i.message)}})};this._resume=()=>{this._once("resume",()=>this._call({type:"petkit_feeder/set_schedule_enabled",enabled:!0}))};this._skip=(e,t)=>{this._once(`skip:${e.id}`,()=>this._call({type:"petkit_feeder/skip_meal",meal_id:e.id,skip:t}))};this._dismiss=(e)=>{this._once(`alert:${e.id}`,()=>this._call({type:"petkit_feeder/dismiss_alert",alert_id:e.id},["not_found"]))};this._dismissAll=()=>{this._once("alerts",()=>this._call({type:"petkit_feeder/dismiss_alert"}))};this._alertBusy=(e)=>this._pending.has("alerts")||e!==null&&this._pending.has(`alert:${e.id}`)}static version="0.1.0";static properties={_snapshot:{state:!0},_fmt:{state:!0},_days:{state:!0},_daysError:{state:!0},_selected:{state:!0},_feeds:{state:!0},_feedsError:{state:!0},_sheet:{state:!0},_pending:{state:!0},_feedError:{state:!0},_now:{state:!0},_notice:{state:!0},_error:{state:!0}};set hass(e){this._hass=e;let t=e.locale,i=[t?.language,t?.time_format,t?.number_format,e.config?.time_zone].join("|");if(i!==this._fmtKey)this._fmtKey=i,this._fmt=new se(t,e.config?.time_zone||Intl.DateTimeFormat().resolvedOptions().timeZone);this._subscribe()}get hass(){return this._hass}setConfig(e){if(!e)throw Error("Invalid configuration")}getCardSize(){return 10}getGridOptions(){return{columns:"full",min_columns:6}}static getStubConfig(){return{type:"custom:petkit-feeder-card"}}set isPanel(e){this.toggleAttribute("panel",e)}connectedCallback(){super.connectedCallback(),this._stopHeaderTracking=mt(this),this._stopTapGuard=At(this),this._subscribe(),this._syncTimer()}disconnectedCallback(){super.disconnectedCallback(),this._stopHeaderTracking?.(),this._stopTapGuard?.(),this._unsubscribe?.then((e)=>e()).catch(()=>{return}),this._unsubscribe=void 0,clearTimeout(this._retryTimer),this._listening?.removeEventListener("ready",this._onReconnect),this._listening=void 0,clearInterval(this._timer),this._timer=void 0,this._period=0}_subscribe(){if(!this._hass||!this.isConnected||this._unsubscribe)return;let e=this._hass.connection;if(this._listening!==e)this._listening?.removeEventListener("ready",this._onReconnect),e.addEventListener("ready",this._onReconnect),this._listening=e;clearTimeout(this._retryTimer);let t=e.subscribeMessage((i)=>this._onSnapshot(i),{type:"petkit_feeder/subscribe"},{resubscribe:!1});this._unsubscribe=t,t.catch((i)=>{if(this._unsubscribe!==t)return;this._unsubscribe=void 0;let s=D(i),n=s.code==="not_found"||s.code==="unknown_command";if(this._error=n?"Petkit Feeder is not set up. Add it in Settings → Devices & services.":s.message,n&&this.isConnected)this._retryTimer=setTimeout(()=>this._subscribe(),oi)})}_onSnapshot(e){if(this._snapshot=e,this._error="",this._now=Te(),!e.feeder.online&&this._feedError)this._feedError="";this._loadDays(e),this._syncTimer()}_loadDays(e){let t=e.today,i=[t.date,t.scoops,e.recent[0]?.id??"",e.recent.filter((s)=>s.result==="failed").length,e.alerts.length].join("|");if(i===this._daysKey||this._daysLoading||!this._hass)return;this._daysKey=i,this._daysLoading=!0,this._hass.callWS({type:"petkit_feeder/history",days:ai}).then((s)=>{if(this._days=s.days,this._daysError="",this._selected===t.date)this._loadFeeds(t.date)}).catch((s)=>{if(this._daysKey="",!this._days)this._daysError=D(s).message}).finally(()=>{if(this._daysLoading=!1,this._snapshot&&this._snapshot!==e)this._loadDays(this._snapshot)})}async _loadFeeds(e){if(!this._hass)return;try{let{feeds:t}=await this._hass.callWS({type:"petkit_feeder/feeds",date:e});if(this._selected===e)this._feeds=t,this._feedsError=""}catch(t){if(this._selected===e)this._feedsError=D(t).message}}_syncTimer(){let e=!this.isConnected?0:this._snapshot?.feeding?1000:30000;if(e===this._period)return;clearInterval(this._timer),this._timer=e?setInterval(()=>this._now=Te(),e):void 0,this._period=e}_showNotice(e){this._notice=e,clearTimeout(this._noticeTimer),this._noticeTimer=setTimeout(()=>this._notice="",6000)}async _call(e,t=[]){if(!this._hass)return!1;try{return await this._hass.callWS(e),!0}catch(i){let s=D(i);if(t.includes(s.code))return!0;return this._showNotice(s.message),!1}}async _once(e,t){if(this._pending.has(e))return;this._pending=new Set(this._pending).add(e);try{await t()}finally{let i=new Set(this._pending);i.delete(e),this._pending=i}}_openSheet(e){if(this._sheet=e,this.getBoundingClientRect().top<0)this.scrollIntoView({block:"start"})}render(){let e=this._snapshot;return o`<div class="card">
      ${this._header(e)}
      ${e&&!this._sheet?tt(e.alerts,this._fmt,this._now,{dismiss:this._dismiss,dismissAll:this._dismissAll,busy:this._alertBusy}):c}
      ${this._notice?o`<div class="notice" role="status"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${this._notice}</div>`:c}
      ${this._error?o`<div class="msg">${this._error}</div>`:!e?o`<div class="msg">Loading…</div>`:this._body(e)}
    </div>`}_header(e){let t=e?.feeder;return o`<header>
      <div class="name">
        <ha-icon icon="mdi:cat"></ha-icon>
        <h2>${e?.settings.pet_name||"Feeder"}</h2>
      </div>
      ${t?o`<div class="chips">
            <span class="chip ${t.online?"tone-ok":"tone-bad"}"><span class="led"></span>${t.online?"Online":"Offline"}</span>
            ${t.power==="ac"?o`<span class="chip"><ha-icon icon="mdi:power-plug"></ha-icon>AC power</span>`:t.power==="battery"?o`<span class="chip tone-warn"><ha-icon icon="mdi:battery"></ha-icon>Battery${t.battery_v!==null?o` <span class="num">${this._fmt.number(t.battery_v,1)} V</span>`:c}</span>`:c}
            ${t.food_low===!0?o`<span class="chip tone-warn"><ha-icon icon="mdi:alert-outline"></ha-icon>Food low${t.food_low_since!==null?` since ${this._fmt.when(t.food_low_since,this._now)}`:""}</span>`:t.food_low===!1?o`<span class="chip"><ha-icon icon="mdi:bowl-outline"></ha-icon>Food OK</span>`:c}
            ${t.door_open?o`<span class="chip tone-info"><ha-icon icon="mdi:door-open"></ha-icon>Door open</span>`:c}
          </div>
          ${this._sheet?c:o`<div class="actions">
                <button class="pill small" aria-label="Schedule" @click=${()=>this._openSheet({kind:"schedule",adding:!1})}>
                  <ha-icon icon="mdi:calendar-clock"></ha-icon><span class="label">Schedule</span>
                </button>
                <button class="icon-btn" aria-label="Settings" @click=${()=>this._openSheet({kind:"settings"})}>
                  <ha-icon icon="mdi:cog-outline"></ha-icon>
                </button>
              </div>`}`:c}
    </header>`}_body(e){if(this._sheet?.kind==="schedule")return o`<petkit-schedule .meals=${e.meals} .enabled=${e.schedule_enabled} .settings=${e.settings} .fmt=${this._fmt}
        .run=${this._run} .adding=${this._sheet.adding} @close=${()=>this._sheet=null}></petkit-schedule>`;if(this._sheet?.kind==="settings")return o`<petkit-settings .settings=${e.settings} .buttonEnabled=${e.feeder.button_enabled} .fmt=${this._fmt}
        .run=${this._run} @close=${()=>this._sheet=null} @saved=${()=>this._sheet=null}></petkit-settings>`;return o`<div class="main">
      <div class="col">
        <petkit-feed-panel .snapshot=${e} .fmt=${this._fmt} .now=${this._now} .sending=${this._pending.has("feed")}
          .resuming=${this._pending.has("resume")} .error=${this._feedError} @feed=${this._feed} @resume=${this._resume}
          @schedule=${()=>this._openSheet({kind:"schedule",adding:e.meals.length===0})}></petkit-feed-panel>
        ${Et({rows:lt(e,this._fmt,this._now),total:dt(e.today,e.settings,this._fmt),fmt:this._fmt,unit:e.settings.mass_unit,skip:this._skip,busy:(t)=>this._pending.has(`skip:${t.id}`)})}
      </div>
      <div class="col">
        <petkit-history .days=${this._days} .error=${this._daysError} .selected=${this._selected} .feeds=${this._feeds}
          .feedsError=${this._feedsError} .fmt=${this._fmt} .unit=${e.settings.mass_unit} @pick=${this._pick}></petkit-history>
      </div>
    </div>`}static styles=[ft,y,it,Mt,f`
      :host {
        --pf-header: calc(var(--header-height, 56px) + var(--safe-area-inset-top, 0px));
        container-type: inline-size;
      }
      .card {
        display: flex;
        flex-direction: column;
        gap: var(--pf-gap);
        padding: var(--pf-gap);
        border-radius: var(--pf-radius);
        border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--pf-hairline));
        background: var(--pf-bg);
        box-shadow: var(--ha-card-box-shadow, none);
      }
      :host([panel]) .card {
        min-height: calc(100dvh - var(--pf-header));
        border-radius: 0;
        border: 0;
      }
      header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 12px;
        min-height: 44px;
      }
      .name {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        color: var(--pf-accent);
        --mdc-icon-size: 26px;
      }
      h2 {
        font-size: 22px;
        font-weight: 600;
        color: var(--pf-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        flex: 1 1 auto;
        min-width: 0;
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 30px;
        padding: 0 10px;
        border-radius: 999px;
        background: var(--pf-surface);
        border: 1px solid var(--pf-hairline);
        color: var(--pf-text-2);
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }
      .chip[class*="tone-"] {
        color: var(--tone);
        border-color: color-mix(in srgb, var(--tone) 35%, transparent);
        background: color-mix(in srgb, var(--tone) 10%, var(--pf-bg));
      }
      .led {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--tone);
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
      }
      .main {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--pf-gap);
        container-type: inline-size;
      }
      .col {
        display: flex;
        flex-direction: column;
        gap: var(--pf-gap);
        min-width: 0;
      }
      .msg {
        padding: 48px 16px;
        text-align: center;
        color: var(--pf-text-2);
        font-size: 16px;
      }
      .notice {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        padding: 8px 14px;
        border-radius: var(--pf-radius-inner);
        border: 1px solid color-mix(in srgb, var(--pf-amber) 40%, transparent);
        background: color-mix(in srgb, var(--pf-amber) 10%, var(--pf-bg));
        font-size: 14px;
        font-weight: 500;
        --mdc-icon-size: 20px;
      }
      @container (min-width: 720px) {
        .main {
          grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
        }
        petkit-history {
          flex: 1;
        }
      }
      @container (max-width: 520px) {
        .card {
          padding: 10px;
          gap: 10px;
        }
        .chips {
          order: 3;
          flex-basis: 100%;
        }
        .actions .label {
          display: none;
        }
        .actions .pill {
          width: 44px;
          min-height: 44px;
          padding: 0;
        }
      }
    `]}b("petkit-feeder-card",Ct);var Ae=window;Ae.customCards=Ae.customCards??[];Ae.customCards.push({type:"petkit-feeder-card",name:"Petkit Feeder",description:"Meals, Feed now, today's feeds and history for the Petkit Fresh Element Mini feeder."});
