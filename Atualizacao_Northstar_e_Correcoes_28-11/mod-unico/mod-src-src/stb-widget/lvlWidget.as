class lvlWidget extends MovieClip
{
   var combat;
   var lvlExp_Text;
   var lvlMeter_Meter;
   var lvl_Combat;
   var lvl_Data;
   var lvl_Exp;
   var lvl_ExpMax;
   var lvl_Level;
   var lvl_Text;
   var lvl_preset;
   var meter1;
   var meter2;
   var meter3;
   var meter4;
   function lvlWidget()
   {
      super();
      this._visible = true;
      this.lvl_Text.text = "0";
      this.lvlExp_Text.text = "0";
   }
   function Update(a)
   {
      this.lvl_Data = a.split("|");
      if(typeof _root.northstarClassData == "string" && _root.northstarClassData.length > 0)
      {
         var classData = _root.northstarClassData.split("|");
         if(classData.length == 3)
         {
            this.lvl_Data[0] = classData[0];
            this.lvl_Data[1] = classData[1];
            this.lvl_Data[2] = classData[2];
         }
      }
      this.lvl_Exp = int(this.lvl_Data[0]);
      this.lvl_ExpMax = int(this.lvl_Data[1]);
      this.lvl_Level = int(this.lvl_Data[2]);
      this.lvl_Combat = int(this.lvl_Data[3]);
      if(this.lvl_preset == 1)
      {
         this.lvl_Text.text = "" + this.lvl_Level;
         com.greensock.TweenLite.to(this.lvlMeter_Meter,0.25,{_width:this.getMeter(this.lvl_Exp,this.lvl_ExpMax,132),easing:com.greensock.easing.Linear.easeNone});
         this.lvlExp_Text.text = this.lvl_Exp + "/" + this.lvl_ExpMax + " [" + int(this.lvl_Exp / this.lvl_ExpMax * 100) + "%]";
      }
      if(this.lvl_preset == 2)
      {
         this.lvl_Text.text = "lv." + this.lvl_Level;
         com.greensock.TweenLite.to(this.lvlMeter_Meter,0.25,{_width:this.getMeter(this.lvl_Exp,this.lvl_ExpMax,65.7),easing:com.greensock.easing.Linear.easeNone});
      }
      if(this.lvl_preset == 3)
      {
         this.lvl_Text.text = "lv." + this.lvl_Level;
      }
      var _loc2_;
      if(this.lvl_preset == 4)
      {
         this.lvl_Text.text = "" + this.lvl_Level;
         this.lvlExp_Text.text = this.lvl_Exp + " / " + this.lvl_ExpMax;
         if(this.lvl_Combat == 0)
         {
            this.combat._visible = false;
         }
         if(this.lvl_Combat == 1)
         {
            this.combat._visible = true;
         }
         _loc2_ = this.lvl_Exp / this.lvl_ExpMax;
         if(_loc2_ < 0)
         {
            _loc2_ = 0;
         }
         if(_loc2_ > 1)
         {
            _loc2_ = 1;
         }
         if(_loc2_ >= 0 && _loc2_ <= 0.25)
         {
            this.meter1.meter._width = 100 * _loc2_ * 4;
            this.meter2.meter._width = 0;
            this.meter3.meter._width = 0;
            this.meter4.meter._width = 0;
         }
         else if(_loc2_ > 0.25 && _loc2_ <= 0.5)
         {
            this.meter1.meter._width = 100;
            this.meter2.meter._width = 100 * (_loc2_ - 0.25) * 4;
            this.meter3.meter._width = 0;
            this.meter4.meter._width = 0;
         }
         else if(_loc2_ > 0.5 && _loc2_ <= 0.75)
         {
            this.meter1.meter._width = 100;
            this.meter2.meter._width = 100;
            this.meter3.meter._width = 100 * (_loc2_ - 0.5) * 4;
            this.meter4.meter._width = 0;
         }
         else if(_loc2_ > 0.75 && _loc2_ <= 1)
         {
            this.meter1.meter._width = 100;
            this.meter2.meter._width = 100;
            this.meter3.meter._width = 100;
            this.meter4.meter._width = 100 * (_loc2_ - 0.75) * 4;
         }
      }
   }
   function getMeter(v, v_max, meter)
   {
      var _loc1_;
      if(v < 0)
      {
         _loc1_ = 0;
      }
      else if(v > v_max)
      {
         _loc1_ = meter;
      }
      else
      {
         _loc1_ = v / v_max * meter;
      }
      return _loc1_;
   }
   function tweenAlpha(a)
   {
      com.greensock.TweenLite.to(this,0.5,{_alpha:a,easing:com.greensock.easing.Linear.easeNone});
   }
   function setlvlPreset(a)
   {
      if(a == 1 || a == 2 || a == 3 || a == 4)
      {
         this.gotoAndPlay("preset5");
         this.gotoAndPlay("preset" + a);
         this.lvl_preset = a;
      }
      else
      {
         this.gotoAndPlay("preset5");
         this.gotoAndPlay("preset1");
         this.lvl_preset = 1;
      }
   }
   function setVisible(a)
   {
      this._visible = a;
   }
   function setScale(a)
   {
      this._xscale = a;
      this._yscale = a;
   }
   function setPosX(widgetX)
   {
      this._x = widgetX;
   }
   function setPosY(widgetY)
   {
      this._y = widgetY;
   }
   function setAlpha(a_alpha)
   {
      this._alpha = a_alpha;
   }
}
