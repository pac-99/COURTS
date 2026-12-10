/* COURTS config. Set once by the app owner. Players never see this. Only publishable keys belong here. */
window.COURTS_CONFIG = {
  /* Roboflow publishable key (starts with rf_). Empty = the 360° video check-in runs in demo mode. */
  roboflowKey: '',
  /* Shared check-ins database (Supabase project "courts"). Publishable key; row-level security limits it. */
  supabaseUrl: 'https://anhwgfrubnjoryabgwat.supabase.co',
  supabaseKey: 'sb_publishable_EnLMyMMw1sIorgExTOQ92g_xmSIiKeO',
  /* No real camera sites exist yet. These venues show a simulated camera reading, always labelled "Demo". Set to [] to turn it off. */
  demoCameraVenues: ["5", "6"]
};
