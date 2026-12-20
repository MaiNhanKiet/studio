// Danh mục đá dùng thử (lấy theo demo memora-3d). Khi nối backend, thay bằng danh mục đá thật của hệ thống.
export const STONES=[
 {id:'MOI',name:'Moissanite',color:'#d0eaff',prompt:'colorless moissanite'},
 {id:'CZ',name:'Cubic Zirconia',color:'#eef7ff',prompt:'colorless cubic zirconia'},
 {id:'RUBY',name:'Ruby',color:'#ae234d',prompt:'red ruby'},
 {id:'SAPPHIRE',name:'Sapphire',color:'#2a50b9',prompt:'blue sapphire'}
];
export const stoneOf=id=>STONES.find(s=>s.id===id)||STONES[0];
export const CUTS=[['round','Tròn'],['oval','Oval'],['square','Vuông']];
export const SIZE={min:.6,max:5,step:.1};
export const MAX_STONES=40;
export const STONE_GAP_MM=.2;
// Số thử nghiệm, CẦN KỸ THUẬT XÁC NHẬN trước khi sản xuất.
// base: bán kính đế so với bán kính đá; edge: chừa mép; drop: độ cong cho phép; seat: độ sâu ổ đá; wall: kim loại còn lại.
export const SETTINGS={
 PRONG_4:{name:'4 chấu nổi',base:.62,edge:.2,drop:size=>.3+.12*size,seat:()=>.25,wall:.8,lift:.8},
 FLUSH:{name:'Chìm',base:1,edge:.45,drop:()=>.3,seat:size=>.48*size,wall:1,lift:.04}
};
