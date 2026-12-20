import {readdir,readFile} from 'node:fs/promises';
// Small, dependency-free ZIP archive for the unpacked extension.
export async function extensionZip(dir='browser_extension'){
 let offset=0;const records=[],directory=[];
 for(const file of (await readdir(dir)).sort()){
  if(!/^[a-zA-Z0-9_.-]+$/.test(file))throw Error('Unsafe extension filename');
  const name=Buffer.from(file),data=await readFile(dir+'/'+file);
  let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}crc=(crc^0xffffffff)>>>0;
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);records.push(local,name,data);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);directory.push(central,name);offset+=30+name.length+data.length;
 }
 const end=Buffer.alloc(22),size=directory.reduce((n,b)=>n+b.length,0);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length/2,8);end.writeUInt16LE(directory.length/2,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);return Buffer.concat([...records,...directory,end]);
}
