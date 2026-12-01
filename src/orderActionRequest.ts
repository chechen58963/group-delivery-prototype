// Pickup method actions have a separate API; pickup acknowledgement is an order action.
const pickupMethodActions = new Set(['pickup-propose', 'pickup-agree', 'pickup-reset', 'pickup-dropoff'])
export function orderActionRequest(action:string, postId:string, data:Record<string,unknown>={}) {
  if(action==='delivery-ready')return {name:'gd_delivery_action',args:{p_action:'ready',p_post:postId,p_data:data}}
  if(action.startsWith('origin-'))return {name:'gd_origin_action',args:{p_action:action.slice(7),p_post:postId,p_data:data}}
  if(action.startsWith('meeting-'))return {name:'gd_meeting_action',args:{p_action:action.slice(8),p_post:postId,p_data:data}}
  if(action.startsWith('platform-'))return {name:'gd_platform_checkout',args:{p_action:action.slice(9),p_post:postId,p_data:data}}
  if(pickupMethodActions.has(action))return {name:'gd_pickup_action',args:{p_action:action.slice(7),p_post:postId,p_data:data}}
  if(action==='room-time')return {name:'gd_update_room_time_checked',args:{p_post:postId,p_start:data.start,p_end:data.end,p_expected:data.expected??null}}
  return {name:'gd_order_action',args:{p_action:action,p_post:postId,p_data:data}}
}
